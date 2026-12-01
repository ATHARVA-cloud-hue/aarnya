import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  BellRing,
  Camera,
  Clock,
  FileText,
  FlaskConical,
  LayoutGrid,
  MessageSquare,
  Route as RouteIcon,
  Settings,
  TreePine,
} from 'lucide-react';

/**
 * The routes of build brief section 8, in the order the brief lists them,
 * plus /forecast -- the habitat-loss driver model, which extends /habitat and
 * sits beside it.
 *
 * All eleven are built. The `built` flag that gated the navigation while the
 * app was under construction has been removed along with the placeholder
 * screen it pointed at, rather than left behind as dead state.
 */

export interface RouteDef {
  path: string;
  label: string;
  short: string;
  icon: LucideIcon;
  /** One-line purpose, used in the nav tooltip. */
  purpose: string;
}

export const ROUTES: RouteDef[] = [
  {
    path: '/command',
    label: 'Command Centre',
    short: 'Command',
    icon: Activity,
    purpose:
      'The operational picture: where the squeeze is, the interface plotted, trigger and tier status.',
  },
  {
    path: '/register',
    label: 'Risk Register',
    short: 'Register',
    icon: LayoutGrid,
    purpose: 'All 685 cells, sortable and filterable, with a detail drawer per cell.',
  },
  {
    path: '/alerts',
    label: 'Alerts & Dispatch',
    short: 'Alerts',
    icon: BellRing,
    purpose:
      'Tier doctrine, the alert composer, WhatsApp dispatch and the audit trail.',
  },
  {
    path: '/habitat',
    label: 'Habitat Change',
    short: 'Habitat',
    icon: TreePine,
    purpose: 'Feed 1: how the NDVI change surface is built and what it measured.',
  },
  {
    path: '/forecast',
    label: 'Driver Model',
    short: 'Drivers',
    icon: FlaskConical,
    purpose:
      'What drives measured habitat loss, and why one period is not enough to forecast it.',
  },
  {
    path: '/cameras',
    label: 'Camera Network',
    short: 'Cameras',
    icon: Camera,
    purpose: 'Feed 2: the detection funnel, edge hardware and MegaDetector pipeline.',
  },
  {
    path: '/reports',
    label: 'Citizen Reports',
    short: 'Reports',
    icon: MessageSquare,
    purpose: 'Feed 3: intake, the verification queue and report mapping.',
  },
  {
    path: '/corridors',
    label: 'Connectivity',
    short: 'Corridors',
    icon: RouteIcon,
    purpose: 'The resistance surface and the pinch points between SGNP and Tungareshwar.',
  },
  {
    path: '/timeline',
    label: 'Incident History',
    short: 'Timeline',
    icon: Clock,
    purpose:
      'The four documented events, cross-referenced to the cells they fall in.',
  },
  {
    path: '/method',
    label: 'Method & Sources',
    short: 'Method',
    icon: FileText,
    purpose: 'The five-stage loop, data provenance, thresholds and cost position.',
  },
  {
    path: '/admin',
    label: 'Settings',
    short: 'Admin',
    icon: Settings,
    purpose: 'Tune thresholds, manage recipient groups, re-run the pipeline.',
  },
];

export const DEFAULT_ROUTE = '/command';
