// Database access for products (BE-2.3).
import type { Db } from '../../db';
import type { Product } from '../../generated/prisma/client';

export function createProductRepo(db: Db) {
  return {
    /** Products that can be offered, in a stable order. */
    async listActive(): Promise<Product[]> {
      return db.product.findMany({ where: { active: true }, orderBy: { powerWp: 'asc' } });
    },

    async findById(id: string): Promise<Product | null> {
      return db.product.findUnique({ where: { id } });
    },
  };
}

export type ProductRepo = ReturnType<typeof createProductRepo>;
