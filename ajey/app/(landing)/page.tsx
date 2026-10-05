import snapshot from "@/data/market-snapshot.json";
import { snapshotFeed } from "@/lib/landing/market-feed";
import MotionProvider from "@/components/landing/motion-provider";
import { LiveMarketProvider } from "@/components/landing/live-market";
import Nav from "@/components/landing/nav";
import TapeCounter from "@/components/landing/tape-counter";
import Footer from "@/components/landing/footer";
import Hero from "@/components/landing/hero";
import Problem from "@/components/landing/problem";
import Idea from "@/components/landing/idea";
import HowItWorks from "@/components/landing/how-it-works";
import Proof from "@/components/landing/proof";
import Hosts from "@/components/landing/hosts";
import Lore from "@/components/landing/lore";
import SendOff from "@/components/landing/sendoff";
import { SunsetDivider } from "@/components/landing/ui";

export default function LandingPage() {
  const initial = snapshotFeed(snapshot);
  return (
    <MotionProvider>
      <LiveMarketProvider initial={initial}>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Nav />
        <main id="main">
          <Hero />
          <Problem />
          <Idea />
          <SunsetDivider />
          <HowItWorks />
          <Proof />
          <SunsetDivider />
          <Hosts />
          <Lore />
          <SunsetDivider />
          <SendOff />
        </main>
        <Footer />
        <TapeCounter />
        <div className="fx-grain" aria-hidden="true" />
        <div className="fx-scan" aria-hidden="true" />
      </LiveMarketProvider>
    </MotionProvider>
  );
}
