import type { ProductWeight } from './types.ts'

export interface ProductComparison {
  productCode: string
  productName: string
  result: 'match' | 'weight_mismatch' | 'missing_on_invoice' | 'missing_on_packing_list'
  /** Zero when the product is not on the invoice. */
  invoiceGrams: number
  /** Zero when the product is not on the packing list. */
  packingListGrams: number
  /** Packing list minus invoice: negative when the packing list is lighter. */
  differenceGrams: number
}

/** One entry per product: invoice order first, then products only on the packing list. */
export function compare(invoiceLines: ProductWeight[], boxes: ProductWeight[]): ProductComparison[] {
  const invoice = sumByProduct(invoiceLines)
  const packingList = sumByProduct(boxes)
  const names = new Map([...invoiceLines, ...boxes].map((item) => [item.productCode, item.productName]))

  return [...names].map(([productCode, productName]) => {
    const invoiceGrams = invoice.get(productCode) ?? 0
    const packingListGrams = packingList.get(productCode) ?? 0
    const differenceGrams = packingListGrams - invoiceGrams
    let result: ProductComparison['result'] = differenceGrams === 0 ? 'match' : 'weight_mismatch'
    if (!invoice.has(productCode)) result = 'missing_on_invoice'
    if (!packingList.has(productCode)) result = 'missing_on_packing_list'
    return { productCode, productName, result, invoiceGrams, packingListGrams, differenceGrams }
  })
}

function sumByProduct(items: ProductWeight[]) {
  const grams = new Map<string, number>()
  for (const { productCode, weightGrams } of items) {
    grams.set(productCode, (grams.get(productCode) ?? 0) + weightGrams)
  }
  return grams
}
