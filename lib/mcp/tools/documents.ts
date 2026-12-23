import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { db } from "@/lib/db";
import { document, documentFolder, contact } from "@/lib/db/schema";
import { eq, and, desc, or, sql, ilike, isNull } from "drizzle-orm";
import { notDeleted } from "@/lib/db/soft-delete";
import { requireRole } from "@/lib/api/require-role";
import { AuthError } from "@/lib/api/auth-context";
import { wrapTool } from "@/lib/mcp/errors";
import { checkStorageLimit } from "@/lib/api/check-limit";
import { getUploadUrl } from "@/lib/s3";
import type { AuthContext } from "@/lib/api/auth-context";

export function registerDocumentTools(server: McpServer, ctx: AuthContext) {
  server.tool(
    "list_contact_files",
    "List files attached to a contact. Returns shared files and your own private files.",
    {
      contactId: z
        .string()
        .describe("UUID of the contact"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(50)
        .describe("Number of files to return (max 100)"),
      page: z
        .number()
        .int()
        .min(1)
        .optional()
        .default(1)
        .describe("Page number"),
    },
    (params) =>
      wrapTool(ctx, async () => {
        const ct = await db.query.contact.findFirst({
          where: and(
            eq(contact.id, params.contactId),
            eq(contact.organizationId, ctx.organizationId),
            notDeleted(contact.deletedAt)
          ),
        });
        if (!ct) throw new Error("Contact not found");

        const conditions = [
          eq(document.organizationId, ctx.organizationId),
          eq(document.entityType, "contact"),
          eq(document.entityId, params.contactId),
          notDeleted(document.deletedAt),
          or(
            eq(document.visibility, "organization"),
            and(eq(document.visibility, "private"), eq(document.uploadedBy, ctx.userId))
          ),
        ];

        const offset = (params.page - 1) * params.limit;

        const files = await db.query.document.findMany({
          where: and(...conditions),
          orderBy: desc(document.createdAt),
          limit: params.limit,
          offset,
        });

        const [countResult] = await db
          .select({ count: sql<number>`count(*)`.mapWith(Number) })
          .from(document)
          .where(and(...conditions));

        return {
          files,
          total: Number(countResult?.count ?? 0),
          page: params.page,
          limit: params.limit,
        };
      })
  );

  server.tool(
    "upload_contact_file",
    "Upload a file to a contact. Returns a presigned S3 upload URL. File size in bytes.",
    {
      contactId: z
        .string()
        .describe("UUID of the contact"),
      fileName: z
        .string()
        .min(1)
        .describe("Name of the file"),
      fileSize: z
        .number()
        .int()
        .min(1)
        .describe("File size in bytes"),
      mimeType: z
        .string()
        .min(1)
        .describe("MIME type of the file (e.g. application/pdf)"),
      visibility: z
        .enum(["organization", "private"])
        .optional()
        .default("organization")
        .describe("Visibility: 'organization' (shared) or 'private' (only you)"),
    },
    (params) =>
      wrapTool(ctx, async () => {
        requireRole(ctx, "manage:contacts");

        const ct = await db.query.contact.findFirst({
          where: and(
            eq(contact.id, params.contactId),
            eq(contact.organizationId, ctx.organizationId),
            notDeleted(contact.deletedAt)
          ),
        });
        if (!ct) throw new Error("Contact not found");

        await checkStorageLimit(ctx.organizationId, params.fileSize);

        const fileKey = `documents/${ctx.organizationId}/${Date.now()}-${params.fileName}`;
        const uploadUrl = await getUploadUrl(fileKey, params.mimeType);

        const [doc] = await db
          .insert(document)
          .values({
            organizationId: ctx.organizationId,
            fileName: params.fileName,
            fileKey,
            fileSize: params.fileSize,
            mimeType: params.mimeType,
            entityType: "contact",
            entityId: params.contactId,
            visibility: params.visibility,
            uploadedBy: ctx.userId,
          })
          .returning();

        return { document: doc, uploadUrl };
      })
  );

  server.tool(
    "list_entity_files",
    "List files/attachments linked to any business entity (invoice, bill, payment, journal entry, bank transaction, contact, etc.). Returns shared files and your own private files. File sizes are in bytes.",
    {
      entityType: z
        .string()
        .min(1)
        .describe(
          "Type of entity the files are attached to, e.g. 'invoice', 'bill', 'payment', 'journal_entry', 'bank_transaction', 'contact'"
        ),
      entityId: z
        .string()
        .uuid()
        .describe("UUID of the entity to list attachments for"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(50)
        .describe("Number of files to return (max 100)"),
      page: z
        .number()
        .int()
        .min(1)
        .optional()
        .default(1)
        .describe("Page number"),
    },
    (params) =>
      wrapTool(ctx, async () => {
        const conditions = [
          eq(document.organizationId, ctx.organizationId),
          eq(document.entityType, params.entityType),
          eq(document.entityId, params.entityId),
          notDeleted(document.deletedAt),
          or(
            eq(document.visibility, "organization"),
            and(eq(document.visibility, "private"), eq(document.uploadedBy, ctx.userId))
          ),
        ];

        const offset = (params.page - 1) * params.limit;

        const files = await db.query.document.findMany({
          where: and(...conditions),
          orderBy: desc(document.createdAt),
          limit: params.limit,
          offset,
        });

        const [countResult] = await db
          .select({ count: sql<number>`count(*)`.mapWith(Number) })
          .from(document)
          .where(and(...conditions));

        return {
          files,
          total: Number(countResult?.count ?? 0),
          page: params.page,
          limit: params.limit,
        };
      })
  );

  server.tool(
    "attach_file_to_entity",
    "Attach a file to any business entity (invoice, bill, payment, journal entry, bank transaction, contact, etc.). Returns the document record plus a presigned S3 upload URL the file bytes must be PUT to. File size in bytes.",
    {
      entityType: z
        .string()
        .min(1)
        .describe(
          "Type of entity to attach the file to, e.g. 'invoice', 'bill', 'payment', 'journal_entry', 'bank_transaction', 'contact'"
        ),
      entityId: z
        .string()
        .uuid()
        .describe("UUID of the entity to attach the file to"),
      fileName: z
        .string()
        .min(1)
        .describe("Name of the file"),
      fileSize: z
        .number()
        .int()
        .min(1)
        .describe("File size in bytes"),
      mimeType: z
        .string()
        .min(1)
        .describe("MIME type of the file (e.g. application/pdf)"),
      visibility: z
        .enum(["organization", "private"])
        .optional()
        .default("organization")
        .describe("Visibility: 'organization' (shared) or 'private' (only you)"),
    },
    (params) =>
      wrapTool(ctx, async () => {
        requireRole(ctx, "view:data");

        await checkStorageLimit(ctx.organizationId, params.fileSize);

        const fileKey = `documents/${ctx.organizationId}/${Date.now()}-${params.fileName}`;
        const uploadUrl = await getUploadUrl(fileKey, params.mimeType);

        const [doc] = await db
          .insert(document)
          .values({
            organizationId: ctx.organizationId,
            fileName: params.fileName,
            fileKey,
            fileSize: params.fileSize,
            mimeType: params.mimeType,
            entityType: params.entityType,
            entityId: params.entityId,
            visibility: params.visibility,
            uploadedBy: ctx.userId,
          })
          .returning();

        return { document: doc, uploadUrl };
      })
  );

  server.tool(
    "list_document_folders",
    "List the organization's document folders (id, name, parent folder id). Use these ids with list_documents and move_document_to_folder.",
    {},
    () =>
      wrapTool(ctx, async () => {
        const folders = await db.query.documentFolder.findMany({
          where: and(
            eq(documentFolder.organizationId, ctx.organizationId),
            notDeleted(documentFolder.deletedAt)
          ),
          orderBy: documentFolder.name,
        });
        return {
          folders: folders.map((f) => ({
            id: f.id,
            name: f.name,
            parentId: f.parentId,
            createdAt: f.createdAt,
          })),
        };
      })
  );

  server.tool(
    "list_documents",
    "List the organization's files/documents, optionally filtered by folder, entity or file-name search. Returns file metadata (not the bytes): id, fileName, mimeType, fileSize in bytes, folderId, folderName, entityType, entityId, visibility, createdAt. Private files of other users are excluded.",
    {
      folderId: z
        .string()
        .uuid()
        .optional()
        .describe("Only list files inside this folder UUID."),
      rootOnly: z
        .boolean()
        .optional()
        .describe("When true, only list files that are not inside any folder."),
      entityType: z
        .string()
        .min(1)
        .optional()
        .describe("Only list files attached to this entity type, e.g. 'invoice', 'bill', 'contact'."),
      search: z
        .string()
        .min(1)
        .max(120)
        .optional()
        .describe("Case-insensitive file-name fragment to search for."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .optional()
        .default(50)
        .describe("Number of files to return (max 100)."),
      page: z.number().int().min(1).optional().default(1).describe("Page number."),
    },
    (params) =>
      wrapTool(ctx, async () => {
        const conditions = [
          eq(document.organizationId, ctx.organizationId),
          notDeleted(document.deletedAt),
          or(
            eq(document.visibility, "organization"),
            and(eq(document.visibility, "private"), eq(document.uploadedBy, ctx.userId))
          ),
        ];
        if (params.folderId) conditions.push(eq(document.folderId, params.folderId));
        if (params.rootOnly) conditions.push(isNull(document.folderId));
        if (params.entityType) conditions.push(eq(document.entityType, params.entityType));
        if (params.search) conditions.push(ilike(document.fileName, `%${params.search}%`));

        const offset = (params.page - 1) * params.limit;
        const rows = await db.query.document.findMany({
          where: and(...conditions),
          orderBy: desc(document.createdAt),
          limit: params.limit,
          offset,
          with: { folder: true },
        });
        const [countResult] = await db
          .select({ count: sql<number>`count(*)`.mapWith(Number) })
          .from(document)
          .where(and(...conditions));

        return {
          files: rows.map((d) => ({
            id: d.id,
            fileName: d.fileName,
            mimeType: d.mimeType,
            fileSize: d.fileSize,
            folderId: d.folderId,
            folderName: d.folder?.name ?? null,
            entityType: d.entityType,
            entityId: d.entityId,
            visibility: d.visibility,
            createdAt: d.createdAt,
          })),
          total: Number(countResult?.count ?? 0),
          page: params.page,
          limit: params.limit,
        };
      })
  );

  server.tool(
    "create_document_folder",
    "Create a document folder in the organization's file library. Returns the new folder (id, name, parentId). Fails if a folder with the same name already exists in the same parent.",
    {
      name: z.string().trim().min(1).max(120).describe("Folder name, e.g. '2026 Receipts'."),
      parentId: z
        .string()
        .uuid()
        .nullable()
        .optional()
        .describe("Parent folder UUID. Omit or pass null to create a top-level folder."),
    },
    (params) =>
      wrapTool(ctx, async () => {
        requireRole(ctx, "manage:contacts");
        const parentId = params.parentId ?? null;
        if (parentId) {
          const parent = await db.query.documentFolder.findFirst({
            where: and(
              eq(documentFolder.id, parentId),
              eq(documentFolder.organizationId, ctx.organizationId),
              notDeleted(documentFolder.deletedAt)
            ),
          });
          if (!parent) throw new Error("Parent folder not found");
        }
        const existing = await db.query.documentFolder.findFirst({
          where: and(
            eq(documentFolder.organizationId, ctx.organizationId),
            eq(documentFolder.name, params.name),
            parentId ? eq(documentFolder.parentId, parentId) : isNull(documentFolder.parentId),
            notDeleted(documentFolder.deletedAt)
          ),
        });
        if (existing) throw new Error("A folder with that name already exists here");

        const [folder] = await db
          .insert(documentFolder)
          .values({
            organizationId: ctx.organizationId,
            name: params.name,
            parentId,
          })
          .returning();
        return {
          folder: {
            id: folder.id,
            name: folder.name,
            parentId: folder.parentId,
            createdAt: folder.createdAt,
          },
        };
      })
  );

  server.tool(
    "move_document_to_folder",
    "Move a file/document into a folder, or to the top level by passing folderId null. Members may move files they uploaded; owners and admins may move any organization-visible file. Nothing is deleted.",
    {
      documentId: z.string().uuid().describe("UUID of the document to move."),
      folderId: z
        .string()
        .uuid()
        .nullable()
        .describe("Destination folder UUID, or null to move the file to the top level."),
    },
    (params) =>
      wrapTool(ctx, async () => {
        requireRole(ctx, "manage:contacts");
        const doc = await db.query.document.findFirst({
          where: and(
            eq(document.id, params.documentId),
            eq(document.organizationId, ctx.organizationId),
            notDeleted(document.deletedAt)
          ),
        });
        if (!doc) throw new Error("Document not found");
        if (doc.visibility === "private" && doc.uploadedBy !== ctx.userId) {
          throw new Error("Document not found");
        }
        const isAdmin =
          ctx.role === "owner" ||
          ctx.role === "admin" ||
          (ctx.permissions?.includes("manage:members") ?? false);
        if (doc.uploadedBy !== ctx.userId && !isAdmin) {
          throw new AuthError("You can only move files you uploaded", 403);
        }

        let folderName: string | null = null;
        if (params.folderId) {
          const folder = await db.query.documentFolder.findFirst({
            where: and(
              eq(documentFolder.id, params.folderId),
              eq(documentFolder.organizationId, ctx.organizationId),
              notDeleted(documentFolder.deletedAt)
            ),
          });
          if (!folder) throw new Error("Destination folder not found");
          folderName = folder.name;
        }

        const [updated] = await db
          .update(document)
          .set({ folderId: params.folderId ?? null })
          .where(eq(document.id, doc.id))
          .returning();

        return {
          document: {
            id: updated.id,
            fileName: updated.fileName,
            folderId: updated.folderId,
            folderName,
          },
        };
      })
  );
}
