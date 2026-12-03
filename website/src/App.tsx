import { useEffect } from "react";
import Lenis from "lenis";
import { Nav } from "./components/Nav";
import { Footer } from "./components/Footer";
import { Hero } from "./sections/Hero";
import { WidgetsSection } from "./sections/WidgetsSection";
import { IslandSection } from "./sections/IslandSection";
import { ToolsSection } from "./sections/ToolsSection";
import { FeaturesSection } from "./sections/FeaturesSection";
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
          <WidgetsSection />
        </Live>
        {/* the dark stretch: the app's own surfaces, set into the page like a screen */}
        <div className="dark-band mx-3 overflow-hidden rounded-[36px] sm:mx-4 sm:rounded-[44px]">
          <Live>
            <IslandSection />
          </Live>
          <ToolsSection />
        </div>
        <FeaturesSection />
        <Live>
          <DownloadSection />
        </Live>
      </main>
      <Footer />
    </>
  );
}
