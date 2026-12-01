// Every page whose text can be edited in the admin area. To make a new page
// editable, define its text in a file next to this one and add it here.

import type { ContentDefinition } from "~/lib/content";

import { aboutContent } from "./about";
import { companyContent } from "./company";
import { homeContent } from "./home";
import { partnershipsContent } from "./partnerships";
import { pressContent } from "./press";

export const EDITABLE_CONTENT: ContentDefinition[] = [homeContent, aboutContent, pressContent, partnershipsContent, companyContent];

export function findContent(page: string): ContentDefinition | undefined {
  return EDITABLE_CONTENT.find((definition) => definition.page === page);
}
