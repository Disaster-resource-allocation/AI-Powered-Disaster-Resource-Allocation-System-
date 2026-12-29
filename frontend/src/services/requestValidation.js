export const PEOPLE_COUNT_FIELDS = [
  { key: 'peopleAffected', label: 'number of people affected' },
  { key: 'injuredPeople', label: 'number of injured people' },
  { key: 'trappedPeople', label: 'number of trapped people' },
]

function parseWholeNumber(raw) {
  if (raw === '' || raw === null || raw === undefined) return null
  const normalized = String(raw).trim()
  if (!/^\d+$/.test(normalized)) return NaN
  const parsed = Number(normalized)
  if (!Number.isSafeInteger(parsed) || parsed < 0) return NaN
  return parsed
}

export function getPeopleCountErrors(
  values,
  { requireAll = false, badInputField = null } = {}
) {
  const countErrors = {}
  const parsedValues = {}

  for (const { key, label } of PEOPLE_COUNT_FIELDS) {
    if (badInputField === key) {
      countErrors[key] = 'Please enter a valid non-negative whole number (0 or greater).'
      continue
    }

    const parsed = parseWholeNumber(values[key])
    parsedValues[key] = parsed

    if (parsed === null) {
      if (requireAll) {
        countErrors[key] = `Please enter the ${label}.`
      }
    } else if (Number.isNaN(parsed)) {
      countErrors[key] = 'Please enter a valid non-negative whole number (0 or greater).'
    } else if (key === 'peopleAffected' && parsed < 1) {
      countErrors[key] = 'At least 1 person must be affected.'
    }
  }

  const affected = parsedValues.peopleAffected
  if (typeof affected === 'number' && !Number.isNaN(affected)) {
    const injured = parsedValues.injuredPeople
    if (typeof injured === 'number' && !Number.isNaN(injured) && injured > affected) {
      countErrors.injuredPeople = `Number of injured people cannot exceed the number of people affected (${affected}).`
    }

    const trapped = parsedValues.trappedPeople
    if (typeof trapped === 'number' && !Number.isNaN(trapped) && trapped > affected) {
      countErrors.trappedPeople = `Number of trapped people cannot exceed the number of people affected (${affected}).`
    }
  }

  return countErrors
}
