// The guide page: the fourth layer of embedded help, one section per use case.
// Binds product-ui.spec.md section 9 (embedded help).
import * as React from "react";

export interface GuideSection {
  id: string;
  goal: string;
  steps: string[];
  result: string;
  href: string;
  linkLabel: string;
}

export interface GuidePageProps {
  title: string;
  intro: string;
  sections: GuideSection[];
}

export function GuidePage(props: GuidePageProps): JSX.Element {
  const { title, intro, sections } = props;
  return (
    <main data-guide>
      <h1>{title}</h1>
      <p>{intro}</p>
      {sections.map((section) => (
        <section key={section.id} id={section.id}>
          <h2>{section.goal}</h2>
          <ol>
            {section.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>{section.result}</p>
          <a href={section.href}>{section.linkLabel}</a>
        </section>
      ))}
    </main>
  );
}
