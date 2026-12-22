import type { Prisma } from '@fyp/db';
import type { Destination } from '@fyp/shared';
import { HttpError } from '../plugins/errors';

/** The Prisma client or a transaction client. */
export type DbClient = Prisma.TransactionClient;

/** Checks that ids in a request belong to the organisation. */
export class References {
  constructor(
    private readonly db: DbClient,
    private readonly orgId: string,
  ) {}

  async person(id: string) {
    const person = await this.db.person.findFirst({
      where: { id, orgId: this.orgId, active: true },
    });
    if (!person)
      throw new HttpError(422, 'UNKNOWN_PERSON', 'That person does not exist or is inactive.');
    return person;
  }

  async business(id: string) {
    const found = await this.db.business.count({ where: { id, orgId: this.orgId } });
    if (!found) throw new HttpError(422, 'UNKNOWN_BUSINESS', 'That business does not exist.');
    return id;
  }

  async site(id: string) {
    const found = await this.db.site.count({ where: { id, orgId: this.orgId } });
    if (!found) throw new HttpError(422, 'UNKNOWN_SITE', 'That site does not exist.');
    return id;
  }

  /** An explicit destination, or else the asset's home bay. */
  async destination(
    to: Destination | undefined,
    homeLocationId: string | null,
  ): Promise<Destination> {
    if (to) {
      await this.site(to.siteId);
      if (to.locationId) {
        const found = await this.db.storageLocation.count({
          where: { id: to.locationId, siteId: to.siteId },
        });
        if (!found) {
          throw new HttpError(422, 'UNKNOWN_LOCATION', 'That location is not at the given site.');
        }
      }
      return to;
    }
    if (!homeLocationId) {
      throw new HttpError(
        422,
        'DESTINATION_REQUIRED',
        'This asset has no home bay; say where it goes.',
      );
    }
    const home = await this.db.storageLocation.findUniqueOrThrow({
      where: { id: homeLocationId },
      select: { id: true, siteId: true },
    });
    return { siteId: home.siteId, locationId: home.id };
  }
}
