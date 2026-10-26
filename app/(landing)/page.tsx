import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { BentoFeatures } from "@/components/landing/bento-features";
import { DashboardPreview } from "@/components/landing/dashboard-preview";
import { FeatureSections } from "@/components/landing/feature-sections";
import { FAQ } from "@/components/landing/faq";
import { CTASection } from "@/components/landing/cta-section";

/**
 * The landing page sells one thing: books a Philippine MSME can hand to the
 * BIR. The upstream page also carried a self-hosting pitch, an integrations
 * carousel and a developer-experience block — all true, none of it a reason for
 * a resort owner in El Nido to sign up. They now live in the footer's
 * Developers column (/docs), which is where a developer looks anyway.
 */
export default function Home() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <BentoFeatures />
      <FeatureSections />
      <DashboardPreview />
      <FAQ />
      <CTASection />
    </>
  );
}
