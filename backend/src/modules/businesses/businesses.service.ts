import { ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import type { AuthUser } from '../../common/auth/roles';
import { toPage, type Page, type PageRequest } from '../../common/http/pagination';
import type { BusinessFilters, BusinessRepository } from './businesses.repository';
import {
  toBusinessDto,
  toServiceDto,
  type BusinessDto,
  type BusinessSummaryDto,
  type ServiceDto,
} from './businesses.dto';

export type ListBusinessesInput = PageRequest & BusinessFilters;

export interface BusinessService {
  listBusinesses(input: ListBusinessesInput): Promise<Page<BusinessDto>>;
  listServices(businessId: string): Promise<ServiceDto[]>;
  getSummary(user: AuthUser, businessId: string): Promise<BusinessSummaryDto>;
}

export function createBusinessService(deps: {
  businesses: BusinessRepository;
  /** Injected so tests can control "now". */
  now?: () => Date;
}): BusinessService {
  const { businesses, now = () => new Date() } = deps;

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

    async getSummary(user, businessId) {
      const business = await businesses.findById(businessId);
      if (!business) throw new NotFoundError('Business not found');
      // Only the owner of THIS business: clients and other owners get 403.
      if (business.ownerId !== user.id) {
        throw new ForbiddenError('Only the owner of this business can see its summary');
      }

      const services = await businesses.getServiceSummary(business.id, now());
      return { businessId: business.id, businessName: business.name, services };
    },
  };
}
