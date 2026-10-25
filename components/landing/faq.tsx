import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Container } from "@/components/shared/container";
import { SectionHeader } from "@/components/shared/section-header";
import { APP_NAME } from "@/config/brand";

const faqs = [
  {
    question: `Is ${APP_NAME} free to use?`,
    answer:
      "You can create an organization and keep your books without paying for the core accounting features. Storage-heavy plans are billed, and the source is available under the Apache 2.0 licence if you would rather run it yourself.",
  },
  {
    question: `Can I self-host ${APP_NAME}?`,
    answer: `Yes. ${APP_NAME} runs on Node.js with Postgres, so it can be deployed with Docker on your own server. Self-hosting is a licence right, not an add-on.`,
  },
  {
    question: `Does ${APP_NAME} support multi-currency?`,
    answer: `${APP_NAME} handles transactions in any currency with exchange-rate conversion, including realised and unrealised gain/loss tracking.`,
  },
  {
    question: `How does double-entry bookkeeping work in ${APP_NAME}?`,
    answer: `Every transaction must have balanced debits and credits, and that is enforced at the database level rather than by convention. ${APP_NAME} supports multi-leg journal entries for complex transactions.`,
  },
  {
    question: "Can I migrate from QuickBooks or Xero?",
    answer: `${APP_NAME} supports CSV import with column mapping for QuickBooks, Xero, FreshBooks and Wave. You can import accounts, contacts, invoices, bills, journal entries, products and bank transactions.`,
  },
  {
    question: "Is there an API?",
    answer: `${APP_NAME} is API-first: what the interface does, the REST API can do. It also speaks the Model Context Protocol (MCP), so AI assistants can read and act on your business data through a structured interface rather than screen-scraping.`,
  },
  {
    question: "How do I contribute?",
    answer:
      "The upstream project is open source. Its GitHub repository carries the contributing guidelines, the open issues and the development setup guide.",
  },
  {
    question: `Is ${APP_NAME} suitable for a larger business?`,
    answer: `${APP_NAME} includes audit trails, role-based access control and support for multiple organizations. Beyond accounting it covers inventory, projects, payroll and CRM, so a business does not need a second system for those.`,
  },
  {
    question: "What is MCP support?",
    answer:
      "MCP (Model Context Protocol) is an open standard that lets AI assistants call external tools. The built-in MCP tools cover contacts, invoices, inventory, projects and more, so an agent can work with your data through a defined interface instead of clicking around the UI.",
  },
];

export function FAQ() {
  return (
    <section className="py-16 md:py-20">
      <Container>
        <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
          {/* Left column */}
          <div>
            <SectionHeader
              badge="FAQs"
              title="Frequently asked questions"
              align="left"
              className="mb-6"
            />
            <p className="text-sm text-muted-foreground">
              Can&apos;t find what you&apos;re looking for? Reach out on{" "}
              <a
                href="https://github.com/dubbl-org/dubbl/discussions"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-600 underline underline-offset-4 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
              >
                GitHub Discussions
              </a>
              .
            </p>
          </div>

          {/* Right column */}
          <div>
            <Accordion type="single" collapsible className="w-full">
              {faqs.map((faq, i) => (
                <AccordionItem
                  key={i}
                  value={`item-${i}`}
                  className="border-b border-border"
                >
                  <AccordionTrigger className="py-5 text-left text-base font-medium text-foreground hover:no-underline md:text-lg">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="pb-5 text-muted-foreground">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </Container>
    </section>
  );
}
