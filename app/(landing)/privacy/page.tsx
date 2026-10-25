import type { Metadata } from "next";
import { Shield } from "lucide-react";
import {
  LegalPageLayout,
  Callout,
  type LegalSection,
} from "@/components/legal/legal-page-layout";
import { APP_NAME, SUPPORT_EMAIL } from "@/config/brand";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${APP_NAME} collects, uses and protects personal data under the Philippine Data Privacy Act of 2012 (RA 10173).`,
};

/**
 * Generic Philippine privacy notice.
 *
 * Written against RA 10173 (Data Privacy Act of 2012), its IRR, and NPC
 * Circular 16-01 rather than the UK GDPR text it replaced: the obligations that
 * matter here are the ones the National Privacy Commission enforces.
 *
 * Deliberately placeholder: it names the operator generically and points at the
 * service agreement for the registered business details, because inventing a
 * company registration number or a DPO name would be worse than saying where to
 * find them. Replace the operator block before public launch.
 */

const sections: LegalSection[] = [
  {
    id: "who-we-are",
    title: "Who We Are",
    content: (
      <>
        <p>
          {APP_NAME} is a bookkeeping and invoicing service for Philippine
          businesses. The operator of {APP_NAME} is the{" "}
          <strong>personal information controller</strong> for the data described
          in this policy: it decides what personal data is collected and why.
        </p>
        <p>
          Our registered business name, business address and Data Protection
          Officer are set out in your service agreement and on the invoice issued
          to you, and are available on request at{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <p>
          This policy applies to the hosted {APP_NAME} service. If you self-host
          the software, you are the personal information controller for your own
          instance and are responsible for your own privacy notice.
        </p>
      </>
    ),
  },
  {
    id: "data-we-collect",
    title: "Personal Data We Collect",
    content: (
      <>
        <p>
          We collect only what the service needs to work. In practice that
          means:
        </p>
        <ul>
          <li>
            <strong>Account data</strong> · name, email address, password or
            single-sign-on identity, and organization membership.
          </li>
          <li>
            <strong>Business and BIR data</strong> · registered business name,
            TIN, branch code, RDO and PSIC codes, tax type, registered address,
            and the BIR Form 2303 (Certificate of Registration) you upload.
          </li>
          <li>
            <strong>Transaction data</strong> · invoices, bills, contacts,
            payments and the accounting entries produced from them — which may
            include personal data about your own customers and suppliers.
          </li>
          <li>
            <strong>Usage and technical data</strong> · pages visited, features
            used, device and browser type, and IP address, kept in application
            and audit logs.
          </li>
          <li>
            <strong>Support correspondence</strong> · messages you send us.
          </li>
          <li>
            <strong>Payment data</strong> · handled by our payment processor. We
            store a subscription reference and billing address, not full card
            details.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "why-we-process",
    title: "Why We Process It",
    content: (
      <>
        <p>We process personal data for these purposes:</p>
        <ul>
          <li>Creating and administering your account.</li>
          <li>
            Producing the books, invoices and BIR reports you ask the system to
            produce.
          </li>
          <li>Processing subscription payments.</li>
          <li>
            Keeping the security, integrity and audit trail of the service,
            including the records Philippine tax law requires us to keep.
          </li>
          <li>Responding to support requests and service notices.</li>
          <li>Improving the product using aggregated, non-identifying data.</li>
        </ul>
        <p>
          Our legal bases under Section 12 and Section 13 of RA 10173 are:{" "}
          <strong>performance of a contract</strong> with you;{" "}
          <strong>compliance with a legal obligation</strong> (tax, accounting
          and anti-fraud requirements); <strong>your consent</strong> where we
          ask for it; and our <strong>legitimate interests</strong> in operating
          and securing the service, balanced against your rights.
        </p>
      </>
    ),
  },
  {
    id: "sharing",
    title: "Sharing and Disclosure",
    content: (
      <>
        <p>
          We share personal data only with service providers that help us run{" "}
          {APP_NAME}, and only as needed:
        </p>
        <ul>
          <li>
            <strong>Hosting and storage</strong> · servers, databases and object
            storage that hold your data.
          </li>
          <li>
            <strong>Payment processing</strong> · subscription billing. The
            payment processor handles card data under its own obligations.
          </li>
          <li>
            <strong>Email delivery</strong> · transactional mail such as invoices
            you send and password resets.
          </li>
        </ul>
        <p>
          These providers process data on our instructions or as independent
          controllers, and are bound by their own agreements with us.
        </p>
        <p>
          We may also disclose data where Philippine law requires it — for
          example in response to a lawful order from the Bureau of Internal
          Revenue, a court, or the National Privacy Commission.
        </p>
        <p>
          <strong>We do not sell personal data.</strong>
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "Retention",
    content: (
      <>
        <p>
          Account data is kept while your account is active, then for the period
          needed to close out the relationship.
        </p>
        <p>
          Accounting records, invoices and BIR documents are kept for as long as
          Philippine tax law requires them to be preserved, which can be up to
          ten years from the relevant taxable year. Deleting your account does
          not shorten a statutory retention period.
        </p>
        <p>
          Audit and security logs are kept for a limited period and then deleted
          or anonymised.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "How We Protect It",
    content: (
      <>
        <p>We apply organisational, physical and technical safeguards, including:</p>
        <ul>
          <li>Encryption in transit for all connections to the service.</li>
          <li>Access controls so staff see only what their role requires.</li>
          <li>
            Access logging on financial documents, because an accounting system
            without an audit trail cannot be trusted.
          </li>
          <li>Regular review of dependencies and access rights.</li>
        </ul>
        <p>
          No system is perfectly secure. If you believe your data has been
          compromised, tell us immediately at{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </>
    ),
  },
  {
    id: "your-rights",
    title: "Your Rights as a Data Subject",
    content: (
      <>
        <p>
          Under RA 10173 you have the right to:
        </p>
        <Callout icon={Shield} title="Your rights">
          <ul>
            <li>
              <strong>Be informed</strong> · know whether personal data about you
              is being processed, and why.
            </li>
            <li>
              <strong>Object</strong> · object to processing based on consent or
              legitimate interests.
            </li>
            <li>
              <strong>Access</strong> · obtain a copy of your personal data.
            </li>
            <li>
              <strong>Rectify</strong> · have inaccurate or incomplete data
              corrected.
            </li>
            <li>
              <strong>Erase or block</strong> · request removal where processing
              is unlawful, or where retention is no longer necessary.
            </li>
            <li>
              <strong>Data portability</strong> · receive your data in a
              structured, commonly used format.
            </li>
            <li>
              <strong>Damages</strong> · claim compensation for damage sustained
              from a violation of your rights.
            </li>
            <li>
              <strong>Complain</strong> · lodge a complaint with the National
              Privacy Commission.
            </li>
          </ul>
        </Callout>
        <p>
          To exercise any of these rights, write to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. We will respond
          within fifteen (15) working days as required by the NPC, and tell you if
          a longer period is genuinely needed.
        </p>
        <p>
          Some rights are limited: we cannot delete records that tax law requires
          us to preserve, and we cannot correct a TIN that belongs to someone
          else&apos;s registered business.
        </p>
      </>
    ),
  },
  {
    id: "complaints",
    title: "Complaints",
    content: (
      <>
        <p>
          If our answer does not resolve your concern, you may complain to the
          National Privacy Commission:
        </p>
        <p>
          National Privacy Commission
          <br />
          3rd Floor, Delegation Building, PICC Complex
          <br />
          Roxas Boulevard, Pasay City 1307, Philippines
          <br />
          Email: <a href="mailto:complaints@privacy.gov.ph">complaints@privacy.gov.ph</a>
          <br />
          Website:{" "}
          <a href="https://privacy.gov.ph" target="_blank" rel="noopener noreferrer">
            privacy.gov.ph
          </a>
        </p>
        <p>We would rather hear from you first, so please write to us as well.</p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    content: (
      <>
        <p>
          We use cookies and similar storage for three things: keeping you signed
          in (strictly necessary), remembering interface preferences, and
          counting page views so we know what is used. We do not use advertising
          or cross-site tracking cookies.
        </p>
        <p>
          You can block cookies in your browser. Blocking the strictly necessary
          ones will stop you signing in.
        </p>
      </>
    ),
  },
  {
    id: "children",
    title: "Children",
    content: (
      <>
        <p>
          {APP_NAME} is a business tool and is not intended for anyone under 18.
          We do not knowingly collect personal data from children. If you think a
          child has given us personal data, write to us and we will delete it.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to This Policy",
    content: (
      <>
        <p>
          We may update this policy when the service or the law changes. Material
          changes will be announced in the app or by email at least fifteen (15)
          days before they take effect. The date below is always the version in
          force.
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
          Questions about this policy, or a data subject request, go to{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPageLayout
      badge="Legal"
      title="Privacy Policy"
      subtitle={`How ${APP_NAME} collects, uses and protects personal data, in accordance with the Philippine Data Privacy Act of 2012 (RA 10173).`}
      lastUpdated="26 October 2026"
      sections={sections}
    />
  );
}
