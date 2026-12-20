import ArrowDown from "lucide-react/icons/arrow-down";
import ArrowUp from "lucide-react/icons/arrow-up";
import ArrowUpDown from "lucide-react/icons/arrow-up-down";
import Calendar from "lucide-react/icons/calendar";
import Check from "lucide-react/icons/check";
import ChevronDown from "lucide-react/icons/chevron-down";
import ChevronLeft from "lucide-react/icons/chevron-left";
import ChevronRight from "lucide-react/icons/chevron-right";
import ChevronsLeft from "lucide-react/icons/chevrons-left";
import ChevronsRight from "lucide-react/icons/chevrons-right";
import Columns3 from "lucide-react/icons/columns-3";
import Download from "lucide-react/icons/download";
import GripVertical from "lucide-react/icons/grip-vertical";
import Languages from "lucide-react/icons/languages";
import ListFilter from "lucide-react/icons/list-filter";
import LoaderCircle from "lucide-react/icons/loader-circle";
import Moon from "lucide-react/icons/moon";
import PanelLeft from "lucide-react/icons/panel-left";
import Printer from "lucide-react/icons/printer";
import Search from "lucide-react/icons/search";
import Sun from "lucide-react/icons/sun";
import X from "lucide-react/icons/x";
import type { LucideProps } from "lucide-react";

/**
 * The `lucide-react` wrap site — `.dependency-cruiser.cjs` keeps the icon
 * set behind `src/web/src/components/` so sizes stay consistent and the
 * library stays swappable. Icons render `aria-hidden`: they are
 * decorative, so a control carrying one must name itself. Each glyph is
 * imported from its own `lucide-react/icons/<name>` module rather than the
 * barrel: the barrel's 4,644 icon modules made every dev cold start
 * pre-bundle all of them for the ones used here.
 */

/** Sun glyph — the theme toggle shows it while the UI is dark. */
export function SunIcon(props: LucideProps) {
  return <Sun aria-hidden size={16} {...props} />;
}

/** Moon glyph — the theme toggle shows it while the UI is light. */
export function MoonIcon(props: LucideProps) {
  return <Moon aria-hidden size={16} {...props} />;
}

/** Speech-and-script glyph — the header's language menu trigger. */
export function LanguagesIcon(props: LucideProps) {
  return <Languages aria-hidden size={16} {...props} />;
}

/** Double-ended arrow — a sortable column header with no active sort. */
export function ArrowUpDownIcon(props: LucideProps) {
  return <ArrowUpDown aria-hidden size={14} {...props} />;
}

/** Down arrow — the active sort is descending. */
export function ArrowDownIcon(props: LucideProps) {
  return <ArrowDown aria-hidden size={14} {...props} />;
}

/** Up arrow — the active sort is ascending. */
export function ArrowUpIcon(props: LucideProps) {
  return <ArrowUp aria-hidden size={14} {...props} />;
}

/** Double chevron pointing left — jump to the first page. */
export function ChevronsLeftIcon(props: LucideProps) {
  return <ChevronsLeft aria-hidden size={14} {...props} />;
}

/** Single chevron pointing left — step back one page. */
export function ChevronLeftIcon(props: LucideProps) {
  return <ChevronLeft aria-hidden size={14} {...props} />;
}

/** Single chevron pointing right — step forward one page. */
export function ChevronRightIcon(props: LucideProps) {
  return <ChevronRight aria-hidden size={14} {...props} />;
}

/** Double chevron pointing right — jump to the last page. */
export function ChevronsRightIcon(props: LucideProps) {
  return <ChevronsRight aria-hidden size={14} {...props} />;
}

/** Arrow into a tray — saves a table's rows as a file. */
export function DownloadIcon(props: LucideProps) {
  return <Download aria-hidden size={14} {...props} />;
}

/** Single chevron pointing down — a disclosure trigger's open state. */
export function ChevronDownIcon(props: LucideProps) {
  return <ChevronDown aria-hidden size={16} {...props} />;
}

/** Check mark — the selected indicator inside a `Combobox.Item` or a checked `Menu.RadioItem`. */
export function CheckIcon(props: LucideProps) {
  return <Check aria-hidden size={14} {...props} />;
}

/** Sidebar outline — the header's show/hide-sidebar button. */
export function PanelLeftIcon(props: LucideProps) {
  return <PanelLeft aria-hidden size={16} {...props} />;
}

/** Magnifier — decorates the search input inside a combobox popup. */
export function SearchIcon(props: LucideProps) {
  return <Search aria-hidden size={14} {...props} />;
}

/** Calendar — decorates the `<DateRange>` trigger. */
export function CalendarIcon(props: LucideProps) {
  return <Calendar aria-hidden size={14} {...props} />;
}

/** Cross — removes one chip inside a multi-select field. */
export function XIcon(props: LucideProps) {
  return <X aria-hidden size={12} {...props} />;
}

/** Funnel over lines — the table filter's trigger. */
export function ListFilterIcon(props: LucideProps) {
  return <ListFilter aria-hidden size={14} {...props} />;
}

/** Three columns — the table's column-layout trigger. */
export function Columns3Icon(props: LucideProps) {
  return <Columns3 aria-hidden size={14} {...props} />;
}

/** Raised dots — the drag handle on a column-layout row. */
export function GripVerticalIcon(props: LucideProps) {
  return <GripVertical aria-hidden size={14} {...props} />;
}

/** Spinning ring — a select trigger's option query is in flight. */
export function LoaderCircleIcon(props: LucideProps) {
  return (
    <LoaderCircle
      aria-hidden
      size={14}
      className="animate-spin [animation-duration:1s]"
      {...props}
    />
  );
}

/** Printer glyph — the header's print control. */
export function PrinterIcon(props: LucideProps) {
  return <Printer aria-hidden size={14} {...props} />;
}
