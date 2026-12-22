import type { Metadata } from "next";
import { FileCheck2, Calculator, ShieldAlert } from "lucide-react";
import {
  LegalPageLayout,
  Callout,
  type LegalSection,
} from "@/components/legal/legal-page-layout";
import { APP_NAME, SUPPORT_EMAIL } from "@/config/brand";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `Terms governing use of ${APP_NAME}, a bookkeeping and BIR-preparation service for Philippine businesses.`,
};

/**
 * Generic Philippine terms of service.
 *
 * The BIR section is the part that matters: the software prepares documents from
 * data the customer enters, and it cannot guarantee that BIR accepts a return
 * or that a taxpayer's registration was accurate. Saying so plainly is both
 * honest and the only defensible position.
 *
 * Placeholder like the privacy policy: the operator block points at the service
 * agreement rather than inventing a company registration number.
 */

const sections: LegalSection[] = [
  {
    id: "agreement",
    title: "This Agreement",
    content: (
      <>
        <p>
          These terms govern your use of {APP_NAME}, a hosted bookkeeping,
          invoicing and BIR reporting service for Philippine businesses. By
          creating an account you agree to them. If you are accepting on behalf of
          a business, you confirm you are authorised to do so.
        </p>
        <p>
          The business that operates {APP_NAME} is identified in your service
          agreement and on the invoices issued to you. Where these terms and a
          signed service agreement disagree, the signed agreement wins.
        </p>
      </>
    ),
  },
  {
    id: "the-service",
    title: "The Service",
    content: (
      <>
        <p>
          {APP_NAME} records the transactions you enter, keeps the resulting
          books, generates invoice documents and BIR-format reports for your records using the details
          you provide, and exports BIR reports such as the Sales Book, Purchase
          Book, 2550Q working paper and trial balance.
        </p>
        <p>
          We provide software, not accounting, tax or legal advice. We are not
          your accountant, your auditor or your tax agent, and using the service
          does not create a professional relationship of that kind.
        </p>
      </>
    ),
  },
  {
    id: "bir-responsibilities",
    title: "BIR Registration and Filing",
    content: (
      <>
        <Callout icon={FileCheck2} title="What the software can and cannot do">
          <p>
            {APP_NAME} prepares documents from the taxpayer details you enter and
            from the BIR Form 2303 you upload. It cannot verify with the Bureau of
            Internal Revenue that those details are correct, and it cannot file
            anything on your behalf.
          </p>
        </Callout>
        <p>You are responsible for:</p>
        <ul>
          <li>
            entering your registered business name, TIN, branch code, RDO code,
            PSIC code, tax type and address exactly as they appear on your
            Certificate of Registration;
          </li>
          <li>
            uploading and verifying a genuine, current BIR Form 2303 before
            finalizing or printing invoices;
          </li>
          <li>
            reviewing every invoice, book and return before you issue or file it;
          </li>
          <li>
            meeting your own deadlines, keeping your own backups, and complying
            with the National Internal Revenue Code and BIR issuances;
          </li>
          <li>
            informing us promptly if your registration changes — a new branch,
            a change of tax type, or cancellation of registration.
          </li>
        </ul>
        <p>
          A document produced while your registration details were wrong, or
          before you were registered, remains your responsibility.{" "}
          <strong>
            We do not warrant that any report or invoice will be accepted by the
            BIR.
          </strong>
        </p>
      </>
    ),
  },
  {
    id: "accounts",
    title: "Accounts and Security",
    content: (
      <>
        <p>
          You are responsible for the accuracy of your account information, for
          keeping your credentials confidential, and for everything done under
          your account. Tell us immediately if you believe an account has been
          compromised.
        </p>
        <p>
          Access to financial documents is controlled by roles inside your
          organization. You decide who holds which role; we do not override those
          decisions except where the law requires it.
        </p>
      </>
    ),
  },
  {
    id: "fees",
    title: "Fees and Payment",
    content: (
      <>
        <p>
          Paid plans, prices and billing periods are those shown at the time you
          subscribe or as agreed in your service agreement. Fees are exclusive of
          applicable Philippine taxes unless stated otherwise.
        </p>
        <p>
          Payments are processed by our payment provider. We do not store full
          card details. Late or failed payments may suspend access to paid
          features after notice.
        </p>
        <p>
          Refunds are governed by your service agreement and by applicable
          Philippine consumer law.
        </p>
      </>
    ),
  },
  {
    id: "your-data",
    title: "Your Data and Content",
    content: (
      <>
        <p>
          You own the business records, documents and files you put into{" "}
          {APP_NAME}. You grant us the limited licence needed to host, process,
          back up and display them so we can provide the service.
        </p>
        <p>
          Our handling of personal data is described in the Privacy Policy, which
          forms part of these terms.
        </p>
        <p>
          You are responsible for having a lawful basis to process the personal
          data of your own customers and suppliers that you enter into the system.
        </p>
      </>
    ),
  },
  {
    id: "acceptable-use",
    title: "Acceptable Use",
    content: (
      <>
        <p>You must not use the service to:</p>
        <ul>
          <li>
            issue invoices or documents for a business that is not registered, or
            that misstate a taxpayer identity;
          </li>
          <li>falsify books, records or tax reports;</li>
          <li>
            upload a BIR Form 2303, or any document, that you are not entitled to
            use;
          </li>
          <li>
            attempt to access another organization&apos;s data, or interfere with
            the security or availability of the service;
          </li>
          <li>break any law, including the National Internal Revenue Code.</li>
        </ul>
        <p>
          We may suspend or close an account we reasonably believe is being used
          in breach of this section, and will report where the law requires it.
        </p>
      </>
    ),
  },
  {
    id: "availability",
    title: "Availability and Changes",
    content: (
      <>
        <p>
          We work to keep the service available and to maintain the records
          correctly, but the service is provided on an &quot;as is&quot; and
          &quot;as available&quot; basis to the extent permitted by Philippine
          law. Planned maintenance is announced where practical.
        </p>
        <p>
          Features may change. We will not remove functionality you rely on for
          statutory record-keeping without notice and without giving you a way to
          export your data.
        </p>
      </>
    ),
  },
  {
    id: "liability",
    title: "Limitation of Liability",
    content: (
      <>
        <Callout icon={ShieldAlert} title="Read this part">
          <p>
            To the extent permitted by law, we are not liable for indirect or
            consequential loss, loss of profit, or loss arising from data you
            entered incorrectly, from documents you issued before your
            registration was in order, or from penalties assessed by the BIR for
            filings you made or failed to make.
          </p>
        </Callout>
        <p>
          Where liability cannot be excluded, our total liability arising out of
          or relating to the service is limited to the fees you paid us in the
          twelve months before the event giving rise to the claim.
        </p>
        <p>
          Nothing in these terms limits liability for fraud, wilful misconduct, or
          any liability that Philippine law does not allow to be limited.
        </p>
      </>
    ),
  },
  {
    id: "termination",
    title: "Termination and Export",
    content: (
      <>
        <p>
          You may stop using the service at any time. We may suspend or terminate
          access for material breach, for non-payment after notice, or where we
          are required to by law.
        </p>
        <p>
          On termination you can export your data for a reasonable period. Records
          that Philippine tax law requires to be preserved will be retained for
          the required period, as described in the Privacy Policy.
        </p>
      </>
    ),
  },
  {
    id: "governing-law",
    title: "Governing Law",
    content: (
      <>
        <p>
          These terms are governed by the laws of the Republic of the Philippines.
          Disputes are subject to the exclusive jurisdiction of the courts of the
          place where the operator is registered, unless a signed service
          agreement provides otherwise.
        </p>
      </>
    ),
  },
  {
    id: "changes-to-terms",
    title: "Changes to These Terms",
    content: (
      <>
        <p>
          We may update these terms as the service or the law changes. Material
          changes will be announced in the app or by email at least fifteen (15)
          days before they take effect. Continuing to use the service after that
          date means you accept the updated terms.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    content: (
      <>
        <p>
          Questions about these terms go to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Calculator className="size-4" />
          Software for bookkeeping, not a substitute for your accountant.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPageLayout
      badge="Legal"
      title="Terms of Service"
      subtitle={`The terms that apply when you use ${APP_NAME} for your Philippine business.`}
      lastUpdated="26 October 2026"
      sections={sections}
    />
  );
}
