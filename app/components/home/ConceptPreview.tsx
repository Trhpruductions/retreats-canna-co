// Homepage "First look": the two concept images, each clearly labelled as
// concept art, with the standing note that none of it has been produced.

import { ConceptFigure, ConceptNote } from "~/components/ConceptArt";

export function ConceptPreview() {
  return (
    <section id="first-look" className="section home-concepts" aria-labelledby="first-look-title">
      <div className="container">
        <div className="home-concepts__head">
          <p className="mono home-concepts__kicker" data-reveal>
            Concept art · in development
          </p>
          <h2 id="first-look-title" className="display-m" data-reveal>
            A first look. <span className="spray">Still in the works.</span>
          </h2>
          <p className="lead home-concepts__lede" data-reveal>
            Early renderings of where Retreats Canna Co. could go: the products, the packaging, the merch. They show
            the vision, not anything that exists yet.
          </p>
        </div>
        <div className="concept-pair">
          <ConceptFigure concept="lineup" sizes="(min-width: 1000px) 50vw, 100vw" />
          <ConceptFigure concept="world" sizes="(min-width: 1000px) 50vw, 100vw" />
        </div>
        <div className="home-concepts__note">
          <ConceptNote />
        </div>
      </div>
    </section>
  );
}
