import "./globals.css"
import { Suspense } from "react"
import { Footer } from "./components/Footer"
import { Header } from "./components/Header"
import { Sandbox } from "./components/Sandbox"
import { StickyCopy } from "./components/StickyCopy"
import { SECTIONS } from "./content"
import { Hero } from "./hero/Hero"
import { SetupPrompt } from "./hero/SetupPrompt"
import { Cta, Faq, HowItWorks, Pay, Rack, Results } from "./lazySections"
import { Video } from "./sections/Video"

// The page, top to bottom. From lg the first screen fills the window below the banner and header (FILL: the header's
// 65px and the banner's 36px), its content centred in it: the headline and subhead with the rack beside them on the
// right, then the setup prompt under the copy. Below lg it's one column, with the rack after the prompt. The hero comes
// first in the DOM, so reading order is the copy. --headline is the headline's size: below lg its widest line
// (Hero.tsx) fits the column; from lg it scales with the width and the height.
const FILL = "lg:min-h-[calc(100svh-101px)]"

export const App = () => (
  <>
    <Sandbox />
    <Header />
    <main>
      <div className={`${FILL} mx-auto flex max-w-[1440px] flex-col justify-center lg:px-8 lg:py-10`}>
        <div className="grid grid-cols-1 [--headline:clamp(1.75rem,calc((100vw-2rem)/10.2),4rem)] lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-x-12 lg:[--headline:clamp(2.25rem,min(4.2vw,7svh),4rem)]">
          <Hero />
          <SetupPrompt
            where="hero"
            id={SECTIONS.setup}
            className="mt-8 px-4 sm:px-8 relative z-10 lg:col-start-1 lg:row-start-2 lg:px-0"
          />
          <div className="relative mx-4 mt-10 mb-12 h-56 sm:mx-8 lg:col-start-2 lg:row-start-1 lg:m-0 lg:h-auto">
            <Suspense>
              <Rack />
            </Suspense>
          </div>
        </div>
      </div>
      <Video />
      <Suspense>
        <Results />
      </Suspense>
      <Suspense>
        <HowItWorks />
      </Suspense>
      <Suspense>
        <Pay />
      </Suspense>
      <Suspense>
        <Faq />
      </Suspense>
      <Suspense>
        <Cta />
      </Suspense>
    </main>
    <Footer />
    <StickyCopy />
  </>
)
