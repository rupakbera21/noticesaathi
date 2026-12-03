export interface TotalsBreakdown {
  taxDemand: number | null
  interestDemand: number | null
  penaltyDemand: number | null
  otherDemand?: number | null
  statedTotal: number | null
}

export interface TotalsConsistencyResult {
  computedTotal: number | null
  statedTotal: number | null
  difference: number | null
  isConsistent: boolean
  hasDiscrepancy: boolean
  discrepancyMessage: string | null
}

/**
 * Checks consistency between individual demand items and stated total amount.
 * Pure function. Uses ₹1 tolerance for minor rounding differences.
 */
export function checkTotalsConsistency(breakdown: TotalsBreakdown): TotalsConsistencyResult {
  const { taxDemand, interestDemand, penaltyDemand, otherDemand = 0, statedTotal } = breakdown

  if (
    taxDemand == null ||
    interestDemand == null ||
    penaltyDemand == null ||
    otherDemand == null ||
    statedTotal == null
  )
    return {
      computedTotal: null,
      statedTotal,
      difference: null,
      isConsistent: false,
      hasDiscrepancy: false,
      discrepancyMessage: 'Incomplete breakdown — total cannot be verified.',
    }
  const computedTotal =
    Math.round((taxDemand + interestDemand + penaltyDemand + otherDemand) * 100) / 100
  const normalizedStated = Math.round(statedTotal * 100) / 100
  const difference = Math.round(Math.abs(computedTotal - normalizedStated) * 100) / 100

  // Discrepancy if difference is greater than ₹1
  const isConsistent = difference <= 1.0

  const discrepancyMessage = isConsistent
    ? null
    : `Total mismatch: Sum of tax (₹${taxDemand}) + interest (₹${interestDemand}) + penalty (₹${penaltyDemand}) + other fees (₹${otherDemand}) = ₹${computedTotal}, but notice states ₹${statedTotal}.`

  return {
    computedTotal,
    statedTotal: normalizedStated,
    difference,
    isConsistent,
    hasDiscrepancy: !isConsistent,
    discrepancyMessage,
  }
}
