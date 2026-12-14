const DISASTER_RISK_WEIGHT = {
  earthquake: 1.25,
  fire: 1.22,
  flood: 1.15,
  cyclone: 1.18,
  landslide: 1.2,
  accident: 1.05,
  other: 1.0,
}

export const RESOURCE_LABELS = {
  food: 'Food Packs',
  water: 'Drinking Water (L)',
  medical_kit: 'Medical Kits',
  shelter: 'Shelter Units',
  response_unit: 'Response Units',
}

export function classifyRequestUrgency({
  disasterType = 'Other',
  peopleAffected = 1,
  injuries = 0,
  trappedPeople = 0,
  immediateDanger = false,
  medicalResponseRequired = false,
  helpNeeded = [],
}) {
  const people = Math.max(0, Number(peopleAffected) || 0)
  const injured = Math.max(0, Number(injuries) || 0)
  const trapped = Math.max(0, Number(trappedPeople) || 0)
  const danger = immediateDanger === true || immediateDanger === 'Yes'
  const medical = medicalResponseRequired === true || medicalResponseRequired === 'Yes'
  const dtype = String(disasterType || 'other').trim().toLowerCase()
  const weight = DISASTER_RISK_WEIGHT[dtype] ?? 1.0
  const helpLower = (Array.isArray(helpNeeded) ? helpNeeded : []).map((h) =>
    String(h).toLowerCase()
  )

  let score = 12
  score += Math.min(people, 200) * 0.22
  score += Math.min(injured, 50) * 1.6
  score += Math.min(trapped, 30) * 3.2
  if (danger) score += 24
  if (medical) score += 18
  if (helpLower.some((h) => h.includes('rescue'))) score += 8
  if (helpLower.some((h) => h.includes('medical') || h.includes('medicine'))) score += 6

  score = Math.round(Math.min(100, Math.max(5, score * weight)) * 10) / 10

  let urgency = 'Low'
  if (
    score >= 70 ||
    (trapped > 0 && danger) ||
    trapped >= 3 ||
    injured >= 10 ||
    (danger && medical && people >= 15)
  ) {
    urgency = 'Critical'
    score = Math.max(score, trapped > 0 && danger ? 85 : 75)
  } else if (score >= 46 || injured >= 2 || danger || medical) {
    urgency = 'High'
  } else if (score >= 24 || people >= 12) {
    urgency = 'Medium'
  }

  const reasons = []
  if (trapped > 0) reasons.push(`${trapped} trapped`)
  if (injured > 0) reasons.push(`${injured} injured`)
  if (danger) reasons.push('active immediate danger')
  if (medical) reasons.push('immediate medical response required')
  if (people >= 25) reasons.push(`${people} people affected`)
  if (reasons.length === 0) {
    reasons.push(`${disasterType || 'Incident'} affecting ${people} people`)
  }

  const reasonText = reasons.slice(0, 4).join('; ')
  return {
    urgency,
    score,
    reason: reasonText.charAt(0).toUpperCase() + reasonText.slice(1),
  }
}

export function predictResourceDemand({
  disasterType = 'Other',
  peopleAffected = 1,
  injuries = 0,
  trappedPeople = 0,
  immediateDanger = false,
  medicalResponseRequired = false,
  helpNeeded = [],
  urgency = 'Medium',
}) {
  const people = Math.max(1, Number(peopleAffected) || 1)
  const injured = Math.max(0, Number(injuries) || 0)
  const trapped = Math.max(0, Number(trappedPeople) || 0)
  const danger = immediateDanger === true || immediateDanger === 'Yes'
  const medical = medicalResponseRequired === true || medicalResponseRequired === 'Yes'
  const dtype = String(disasterType || '').toLowerCase()
  const helpLower = (Array.isArray(helpNeeded) ? helpNeeded : []).map((h) =>
    String(h).toLowerCase()
  )

  const mult =
    {
      Critical: 1.35,
      High: 1.15,
      Medium: 1.0,
      Low: 0.85,
    }[urgency] ?? 1.0

  const needsFood =
    helpLower.some((h) => h.includes('food')) ||
    people >= 5 ||
    ['flood', 'cyclone', 'earthquake'].includes(dtype)
  const food = needsFood
    ? Math.ceil(people * 1.5 * mult)
    : Math.max(2, Math.ceil(people * 0.5))

  const needsWater =
    helpLower.some((h) => h.includes('water')) || people >= 3
  const water = needsWater
    ? Math.ceil(people * 2.0 * mult)
    : Math.max(4, people)

  const hasMedHelp = helpLower.some(
    (h) => h.includes('medical') || h.includes('medicine')
  )
  const medical_kit =
    injured > 0 || medical || hasMedHelp
      ? Math.max(2, Math.ceil((injured * 1.5 + people * 0.15) * mult))
      : Math.max(1, Math.ceil(people * 0.05))

  const needsShelter =
    helpLower.some((h) => h.includes('shelter')) ||
    ['flood', 'earthquake', 'cyclone', 'fire', 'landslide'].includes(dtype)
  const shelter = needsShelter ? Math.ceil((people / 4) * mult) : 0

  const needsRescue =
    helpLower.some((h) => h.includes('rescue') || h.includes('transport')) ||
    trapped > 0 ||
    danger
  let units = 1
  if (trapped > 0) units += Math.ceil(trapped / 5)
  if (people >= 30) units += 1
  if (urgency === 'Critical') units += 1
  const response_unit =
    needsRescue || urgency === 'Critical' || urgency === 'High' ? units : 1

  return {
    food,
    water,
    medical_kit,
    shelter,
    response_unit,
  }
}
