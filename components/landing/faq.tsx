import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Container } from "@/components/shared/container";
import { SectionHeader } from "@/components/shared/section-header";
import { APP_NAME, SUPPORT_EMAIL } from "@/config/brand";

const faqs = [
  {
    question: "Is SUSIBooks BIR-accredited?",
    answer:
          "No. SUSIBooks is not BIR-accredited. It is bookkeeping and BIR-preparation software: it enforces sequential invoicing and audit trails, and generates BIR-format reports, but it does not issue official BIR invoices or receipts and does not file returns. You must register your own CAS and handle filing.",
  },
  {
    question: "Do I need an accountant?",
    answer:
      "No. SusiBooks handles the double-entry math in the background, so you can focus on running your business.",
  },
  {
    question: `What does ${APP_NAME} actually do?`,
    answer:
      "It keeps the books the BIR asks for: a Sales Book, a Purchase Book, VAT or percentage tax figures, and a trial balance. You record sales and expenses; the debits and credits are worked out for you.",
  },
  {
    question: "What is BIR Form 2303, and why do you ask for it?",
    answer:
      "It is your Certificate of Registration — the COR the BIR gives you. Uploading it lets us copy your registered name, TIN, branch code, RDO and tax type instead of asking you to type them, and it is what unlocks invoice finalising and BIR report printing.",
  },
  {
    question: "What if I'm not VAT-registered?",
    answer:
      "VAT, percentage tax and exempt taxpayers are all supported. Choose your tax type once and the invoices, reports and totals follow it.",
  },
  {
    question: "Can I still work in Excel?",
    answer:
      "Every report exports to CSV, so you can open the Sales Book or Purchase Book in Excel or hand the file to your bookkeeper. Imports work the other way too — bring in accounts, contacts and invoices from a spreadsheet.",
  },
  {
    question: "What happens if I make a mistake on an invoice?",
    answer:
      "You cancel it with a reason instead of deleting it. The invoice keeps its number, stays visible in the register as cancelled, and drops out of the totals — which is exactly how an auditor expects a book of accounts to behave.",
  },
  {
    question: "Who is this for?",
    answer:
      "Philippine MSMEs: tour operators, resorts and guesthouses, restaurants, retail shops, clinics, agencies and freelancers who invoice businesses. If you file 2550Q, 2551Q or just need clean books, it fits.",
  },
  {
    question: "Is my data safe?",
    answer:
      "Your records live in your own database, every change is logged, and invoices are never quietly edited. We handle personal data under the Data Privacy Act (RA 10173) — see the privacy policy for what we collect and how to ask for a copy or deletion.",
  },
  {
    question: "What does it cost?",
    answer:
      "Plans and limits are on the pricing page, and you can start without a card. Storage adds are billed separately from the books.",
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
              title="Questions Filipino businesses ask us"
              align="left"
              className="mb-6"
            />
            <p className="text-sm text-muted-foreground">
              Can&apos;t find what you&apos;re looking for? Email{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-emerald-600 underline underline-offset-4 hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
              >
                {SUPPORT_EMAIL}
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
