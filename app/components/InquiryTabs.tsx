import { useState } from "react";

import { InquiryForm } from "~/components/InquiryForm";
import { INQUIRY_FORMS, type InquiryKind } from "~/lib/inquiries";

type InquiryTabsProps = {
  /** The forms to offer, in order. The first one is shown to begin with. */
  kinds: InquiryKind[];
  /** Which form to open first, when not the first in the list. */
  initial?: InquiryKind;
};

/**
 * Several inquiry forms behind one row of tabs, inside the standard framed
 * panel. Use it where a page invites more than one kind of inquiry:
 *
 *   <InquiryTabs kinds={["manufacturer", "supplier", "general"]} />
 *
 * Each tab is also a real link to that form's own page (/inquiry/<kind>), so
 * the tabs still work with scripts turned off.
 */
export function InquiryTabs({ kinds, initial }: InquiryTabsProps) {
  const [active, setActive] = useState<InquiryKind>(initial && kinds.includes(initial) ? initial : kinds[0]);
  const spec = INQUIRY_FORMS[active];

  return (
    <div className="form-panel">
      <div className="tabs" role="tablist" aria-label="Type of inquiry">
        {kinds.map((kind) => (
          <a
            key={kind}
            href={`/inquiry/${kind}`}
            role="tab"
            id={`inquiry-tab-${kind}`}
            aria-selected={kind === active}
            aria-controls="inquiry-panel"
            className="tab"
            onClick={(event) => {
              event.preventDefault();
              setActive(kind);
            }}
          >
            {INQUIRY_FORMS[kind].label}
          </a>
        ))}
      </div>
      <div id="inquiry-panel" role="tabpanel" aria-labelledby={`inquiry-tab-${active}`}>
        <h3 className="h-card form-panel__title">{spec.title}</h3>
        <p className="form-panel__intro">{spec.intro}</p>
        <InquiryForm key={active} kind={active} />
      </div>
    </div>
  );
}
