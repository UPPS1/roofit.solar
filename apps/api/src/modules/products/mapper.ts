// Product row → contract `Product` (BE-2.3).
import type { Product as ProductDto } from '@roofit/contracts';
import type { Product } from '../../generated/prisma/client';

export function toProduct(p: Product): ProductDto {
  return { id: p.id, name: p.name, widthM: p.widthM, lengthM: p.lengthM, powerWp: p.powerWp };
}
