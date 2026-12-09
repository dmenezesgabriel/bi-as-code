import ActivityIcon from "lucide-react/icons/activity";
import BanknoteIcon from "lucide-react/icons/banknote";
import BookOpenIcon from "lucide-react/icons/book-open";
import BriefcaseIcon from "lucide-react/icons/briefcase";
import BuildingIcon from "lucide-react/icons/building";
import CalendarIcon from "lucide-react/icons/calendar";
import ChartAreaIcon from "lucide-react/icons/chart-area";
import ChartBarIcon from "lucide-react/icons/chart-bar";
import ChartColumnIcon from "lucide-react/icons/chart-column";
import ChartLineIcon from "lucide-react/icons/chart-line";
import ChartPieIcon from "lucide-react/icons/chart-pie";
import CircleHelpIcon from "lucide-react/icons/circle-help";
import ClockIcon from "lucide-react/icons/clock";
import CloudIcon from "lucide-react/icons/cloud";
import CoinsIcon from "lucide-react/icons/coins";
import CreditCardIcon from "lucide-react/icons/credit-card";
import DatabaseIcon from "lucide-react/icons/database";
import DollarSignIcon from "lucide-react/icons/dollar-sign";
import FactoryIcon from "lucide-react/icons/factory";
import FileIcon from "lucide-react/icons/file";
import FileTextIcon from "lucide-react/icons/file-text";
import FilterIcon from "lucide-react/icons/filter";
import FlagIcon from "lucide-react/icons/flag";
import FolderIcon from "lucide-react/icons/folder";
import GaugeIcon from "lucide-react/icons/gauge";
import GlobeIcon from "lucide-react/icons/globe";
import HouseIcon from "lucide-react/icons/house";
import InfoIcon from "lucide-react/icons/info";
import KeyIcon from "lucide-react/icons/key";
import LayersIcon from "lucide-react/icons/layers";
import LayoutDashboardIcon from "lucide-react/icons/layout-dashboard";
import ListChecksIcon from "lucide-react/icons/list-checks";
import LockIcon from "lucide-react/icons/lock";
import MailIcon from "lucide-react/icons/mail";
import MapIcon from "lucide-react/icons/map";
import MapPinIcon from "lucide-react/icons/map-pin";
import PackageIcon from "lucide-react/icons/package";
import PercentIcon from "lucide-react/icons/percent";
import ReceiptIcon from "lucide-react/icons/receipt";
import SearchIcon from "lucide-react/icons/search";
import ServerIcon from "lucide-react/icons/server";
import SettingsIcon from "lucide-react/icons/settings";
import SheetIcon from "lucide-react/icons/sheet";
import ShieldIcon from "lucide-react/icons/shield";
import ShoppingCartIcon from "lucide-react/icons/shopping-cart";
import StoreIcon from "lucide-react/icons/store";
import TableIcon from "lucide-react/icons/table";
import TargetIcon from "lucide-react/icons/target";
import TrendingDownIcon from "lucide-react/icons/trending-down";
import TrendingUpIcon from "lucide-react/icons/trending-up";
import TruckIcon from "lucide-react/icons/truck";
import UserIcon from "lucide-react/icons/user";
import UsersIcon from "lucide-react/icons/users";
import WalletIcon from "lucide-react/icons/wallet";
import WarehouseIcon from "lucide-react/icons/warehouse";
import WrenchIcon from "lucide-react/icons/wrench";
import type { LucideIcon } from "lucide-react";

/**
 * The page front-matter `icon` catalog, name → Lucide glyph, restating the
 * engine's list (src/engine/page-icon-frontmatter.ts) since the SPA never
 * imports the engine; an integration test pins the two name sets equal.
 * Glyphs are imported by their `…Icon` alias so `map` cannot shadow the
 * global `Map`, and each from its own `lucide-react/icons/<name>` module: the
 * barrel's 4,644 icon modules made every dev cold start pre-bundle all of
 * them for the 73 used here.
 */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  house: HouseIcon,
  "layout-dashboard": LayoutDashboardIcon,
  layers: LayersIcon,
  "chart-column": ChartColumnIcon,
  "chart-bar": ChartBarIcon,
  "chart-line": ChartLineIcon,
  "chart-area": ChartAreaIcon,
  "chart-pie": ChartPieIcon,
  gauge: GaugeIcon,
  "trending-up": TrendingUpIcon,
  "trending-down": TrendingDownIcon,
  activity: ActivityIcon,
  table: TableIcon,
  sheet: SheetIcon,
  database: DatabaseIcon,
  server: ServerIcon,
  cloud: CloudIcon,
  calendar: CalendarIcon,
  clock: ClockIcon,
  users: UsersIcon,
  user: UserIcon,
  building: BuildingIcon,
  briefcase: BriefcaseIcon,
  store: StoreIcon,
  factory: FactoryIcon,
  warehouse: WarehouseIcon,
  truck: TruckIcon,
  package: PackageIcon,
  "shopping-cart": ShoppingCartIcon,
  receipt: ReceiptIcon,
  "credit-card": CreditCardIcon,
  wallet: WalletIcon,
  "dollar-sign": DollarSignIcon,
  coins: CoinsIcon,
  banknote: BanknoteIcon,
  percent: PercentIcon,
  target: TargetIcon,
  flag: FlagIcon,
  map: MapIcon,
  "map-pin": MapPinIcon,
  globe: GlobeIcon,
  mail: MailIcon,
  file: FileIcon,
  "file-text": FileTextIcon,
  folder: FolderIcon,
  "book-open": BookOpenIcon,
  info: InfoIcon,
  "circle-help": CircleHelpIcon,
  settings: SettingsIcon,
  shield: ShieldIcon,
  lock: LockIcon,
  key: KeyIcon,
  wrench: WrenchIcon,
  filter: FilterIcon,
  search: SearchIcon,
  "list-checks": ListChecksIcon,
};
