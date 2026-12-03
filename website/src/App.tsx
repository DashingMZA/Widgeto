import { useEffect } from "react";
import Lenis from "lenis";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";
import { Hero } from "./sections/Hero";
import { Strip } from "./sections/Strip";
import { WidgetsSection } from "./sections/WidgetsSection";
import { IslandSection } from "./sections/IslandSection";
import { ArrangeSection } from "./sections/ArrangeSection";
import { FeaturesSection } from "./sections/FeaturesSection";
import { ToolsSection } from "./sections/ToolsSection";
import { AskSection } from "./sections/AskSection";
import { InsideSection } from "./sections/InsideSection";
import { DownloadSection } from "./sections/DownloadSection";
import { setLenis } from "./lib/scroll";
import { Live } from "./lib/live";

export default function App() {
  // buttery wheel scrolling, unless the visitor asked for less motion; touch screens keep their native scroll
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;
    const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
    setLenis(lenis);
    let raf = 0;
    const tick = (t: number) => {
      lenis.raf(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
      setLenis(null);
    };
  }, []);

  return (
    <>
      <Nav />
      <main>
        <Live margin="0px">
          <Hero />
        </Live>
        <Live>
          <Strip />
        </Live>
        <Live>
          <WidgetsSection />
        </Live>
        <Live>
          <IslandSection />
        </Live>
        <ToolsSection />
        <AskSection />
        <Live>
          <ArrangeSection />
        </Live>
        <Live>
          <FeaturesSection />
        </Live>
        <InsideSection />
        <Live>
          <DownloadSection />
        </Live>
      </main>
      <Footer />
    </>
  );
}
