import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compare } from './compare.ts'

const rice = (weightGrams: number) => ({ productCode: 'RICE-10', productName: 'Rice 10 kg', weightGrams })
const beans = (weightGrams: number) => ({ productCode: 'BEANS-5', productName: 'Black beans 5 kg', weightGrams })

test('box weights that add up to the invoice weight match', () => {
  assert.deepEqual(compare([rice(300)], [rice(100), rice(200)]), [
    {
      productCode: 'RICE-10',
      productName: 'Rice 10 kg',
      result: 'match',
      invoiceGrams: 300,
      packingListGrams: 300,
      differenceGrams: 0,
    },
  ])
})

test('one gram is a mismatch, and the sign is packing list minus invoice', () => {
  const [lighter] = compare([rice(10_000)], [rice(9_999)])
  assert.equal(lighter?.result, 'weight_mismatch')
  assert.equal(lighter.differenceGrams, -1)

  const [heavier] = compare([rice(10_000)], [rice(10_001)])
  assert.equal(heavier?.result, 'weight_mismatch')
  assert.equal(heavier.differenceGrams, 1)
})

test('a product on one side only is reported as missing on the other', () => {
  assert.deepEqual(compare([rice(10_000)], [beans(5_000)]), [
    {
      productCode: 'RICE-10',
      productName: 'Rice 10 kg',
      result: 'missing_on_packing_list',
      invoiceGrams: 10_000,
      packingListGrams: 0,
      differenceGrams: -10_000,
    },
    {
      productCode: 'BEANS-5',
      productName: 'Black beans 5 kg',
      result: 'missing_on_invoice',
      invoiceGrams: 0,
      packingListGrams: 5_000,
      differenceGrams: 5_000,
    },
  ])
})

test('repeated invoice lines for a product are added together', () => {
  const products = compare([rice(10_000), beans(5_000), rice(20_000)], [rice(30_000), beans(5_000)])
  assert.deepEqual(
    products.map((p) => [p.productCode, p.result, p.invoiceGrams]),
    [
      ['RICE-10', 'match', 30_000],
      ['BEANS-5', 'match', 5_000],
    ],
  )
})

test('empty input', () => {
  assert.deepEqual(compare([], []), [])
  assert.equal(compare([rice(1)], [])[0]?.result, 'missing_on_packing_list')
  assert.equal(compare([], [rice(1)])[0]?.result, 'missing_on_invoice')
})
