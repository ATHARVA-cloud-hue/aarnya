import { Antenna, BatteryCharging, Camera, Cpu, Fingerprint, Radio } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * What one camera station is made of, and why each part was chosen.
 *
 * The specification matters to a forest officer for one reason: recurring
 * cost. A station with a SIM card has a monthly bill per pole and dies when
 * the balance runs out. LoRaWAN has neither, which is what makes a dozen
 * stations affordable to a division rather than to a project grant.
 */

interface Part {
  icon: LucideIcon;
  label: string;
  spec: string;
  why: string;
}

const PARTS: Part[] = [
  {
    icon: Radio,
    label: 'PIR motion sensor',
    spec: 'Passive infrared, ~8 m range',
    why: 'Nothing is recorded until something warm moves. Keeps the battery and the storage for events.',
  },
  {
    icon: Camera,
    label: 'IR camera',
    spec: '850 nm infrared illuminator, no visible flash',
    why: 'Leopards move at night. An invisible flash does not startle the animal or advertise the pole.',
  },
  {
    icon: Cpu,
    label: 'Raspberry Pi 4 / Jetson Nano',
    spec: 'MegaDetector v5, on-device inference',
    why: 'Classification happens at the pole. The Pi is cheaper; the Jetson is faster where power allows.',
  },
  {
    icon: Antenna,
    label: 'LoRaWAN radio',
    spec: 'Long range, low bandwidth, licence-free band',
    why: 'Sends a detection record, not video. No SIM, no monthly bill, and it reaches a gateway kilometres away through canopy.',
  },
  {
    icon: BatteryCharging,
    label: 'Solar panel + battery',
    spec: '20 W panel, 12 V sealed battery',
    why: 'No mains at the forest edge. The duty cycle is set so the station survives a week of monsoon cloud.',
  },
  {
    icon: Fingerprint,
    label: 'Rosette re-identification',
    spec: 'Coat-pattern matching across captures',
    why: 'Distinguishes one leopard visiting five times from five leopards. Without it, a capture count is not a population.',
  },
];

export function EdgeStation() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      {PARTS.map((part) => (
        <div
          key={part.label}
          className="flex min-h-0 w-full min-w-0 flex-1 items-center gap-2 overflow-hidden border border-line bg-panel-2/40 px-2 py-1.5"
        >
          <part.icon
            size={13}
            className="mt-0.5 shrink-0 text-forest"
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <div className="flex w-full min-w-0 items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-xs text-text">
                {part.label}
              </span>
            </div>
            <div className="truncate text-2xs text-muted" title={part.spec}>
              {part.spec}
            </div>
            <p className="mt-0.5 text-2xs leading-snug text-dim">{part.why}</p>
          </div>
        </div>
      ))}

      <div className="shrink-0 border border-forest/35 bg-forest/5 px-2 py-1.5">
        <div className="text-2xs font-semibold uppercase tracking-wider text-forest">
          Why no SIM card
        </div>
        <p className="mt-0.5 text-2xs leading-snug text-muted">
          A cellular camera costs a recurring data charge per pole, per month,
          forever, and a division that cannot renew the plan loses the network.
          LoRaWAN sends a few dozen bytes per detection over a licence-free
          band to a gateway the department owns. The running cost after
          installation is battery replacement.
        </p>
      </div>
    </div>
  );
}
