import test from 'node:test'
import assert from 'node:assert/strict'
import { getPeopleCountErrors } from '../src/services/requestValidation.js'

test('requires at least one affected person', () => {
  const errors = getPeopleCountErrors(
    { peopleAffected: '0', injuredPeople: '0', trappedPeople: '0' },
    { requireAll: true }
  )

  assert.equal(errors.peopleAffected, 'At least 1 person must be affected.')
})

test('allows injured and trapped counts to overlap within affected count', () => {
  const errors = getPeopleCountErrors(
    { peopleAffected: '3', injuredPeople: '2', trappedPeople: '2' },
    { requireAll: true }
  )

  assert.deepEqual(errors, {})
})

test('rejects injured or trapped counts greater than affected count', () => {
  const errors = getPeopleCountErrors(
    { peopleAffected: '2', injuredPeople: '3', trappedPeople: '2' },
    { requireAll: true }
  )

  assert.equal(
    errors.injuredPeople,
    'Number of injured people cannot exceed the number of people affected (2).'
  )
  assert.equal(errors.trappedPeople, undefined)
})
