import { NotFoundError } from '../../common/errors/app-error';
import { toPage, type Page, type PageRequest } from '../../common/http/pagination';
import type { BusinessFilters, BusinessRepository } from './businesses.repository';
import { toBusinessDto, toServiceDto, type BusinessDto, type ServiceDto } from './businesses.dto';

export type ListBusinessesInput = PageRequest & BusinessFilters;

export interface BusinessService {
  listBusinesses(input: ListBusinessesInput): Promise<Page<BusinessDto>>;
  listServices(businessId: string): Promise<ServiceDto[]>;
}

export function createBusinessService(deps: { businesses: BusinessRepository }): BusinessService {
  const { businesses } = deps;

  return {
    async listBusinesses({ page, pageSize, category, search }) {
      const { items, total } = await businesses.list({ category, search }, { page, pageSize });
      return toPage(items.map(toBusinessDto), total, { page, pageSize });
    },

    async listServices(businessId) {
      // An unknown business is a 404, not an empty list.
      if (!(await businesses.findById(businessId))) {
        throw new NotFoundError('Business not found');
      }
      const services = await businesses.listServices(businessId);
      return services.map(toServiceDto);
    },
  };
}
