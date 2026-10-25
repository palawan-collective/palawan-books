import { useEffect } from "react";
import { APP_NAME } from "@/config/brand";

/**
 * Sets the browser tab title for client-component dashboard pages.
 * Format: "Section · Page · <product name>"
 */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`;
  }, [title]);
}
