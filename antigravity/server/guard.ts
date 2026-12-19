import type { Decision, Json } from './core'

// Shared by the server and the UI, so both keep the same rule. Types only
// above: the UI is built for the browser and cannot load the server's code.

/** Whether a value takes an option marked risky, or rated 4 or 5 for risk. */
export function isRiskyValue(d: Decision, value: Json | undefined): boolean {
  const ids = Array.isArray(value) ? value : [value]
  return (d.options ?? []).some(o => ids.includes(o.id) && (o.risky === true || (o.meters?.risk ?? 0) >= 4))
}

/** Whether only the user may settle this: hard to undo, or the agent would land on a risky option. */
export function isGuarded(d: Decision): boolean {
  return d.door === 'one-way' || isRiskyValue(d, d.recommendation?.value) || isRiskyValue(d, d.default)
}
