import { validateHouseGeometry } from './domain/geometry-validation.js';
import { calculateHouseWarnings } from './domain/house-warnings.js';
import type { Door, Furniture, HouseDocument, Material, Room, Wall, Window } from './domain/types.js';
import { HouseValidationError, ProjectStore } from './project-store.js';
import { validateHouseDocument, type ValidationIssue } from './schema-validator.js';

export interface MutationResult {
  projectId: string;
  entityId: string;
  warnings: string[];
}

type Entity = Room | Wall | Door | Window | Material | Furniture;
type CollectionName = 'rooms' | 'walls' | 'doors' | 'windows' | 'materials' | 'furniture';

const allEntities = (house: HouseDocument): Entity[] => [
  ...house.materials,
  ...house.rooms,
  ...house.walls,
  ...house.doors,
  ...house.windows,
  ...house.furniture
];

const validateCandidate = (house: HouseDocument): void => {
  const schemaResult = validateHouseDocument(house);
  const geometryIssues = schemaResult.valid ? validateHouseGeometry(house) : [];
  const issues = [...schemaResult.errors, ...geometryIssues];
  if (issues.length > 0) {
    throw new HouseValidationError(issues);
  }
};

export class MutationService {
  constructor(private readonly store: ProjectStore) {}

  async createRoom(projectId: string, room: Room): Promise<MutationResult> {
    return this.append(projectId, 'rooms', room);
  }

  async createWall(projectId: string, wall: Wall): Promise<MutationResult> {
    return this.append(projectId, 'walls', wall);
  }

  async createDoor(projectId: string, door: Door): Promise<MutationResult> {
    return this.append(projectId, 'doors', door);
  }

  async createWindow(projectId: string, window: Window): Promise<MutationResult> {
    return this.append(projectId, 'windows', window);
  }

  async addMaterial(projectId: string, material: Material): Promise<MutationResult> {
    return this.append(projectId, 'materials', material);
  }

  async addFurniture(projectId: string, furniture: Furniture): Promise<MutationResult> {
    return this.append(projectId, 'furniture', furniture);
  }

  private async append<T extends Entity>(
    projectId: string,
    collection: CollectionName,
    entity: T
  ): Promise<MutationResult> {
    const current = await this.store.readHouse(projectId);
    if (allEntities(current).some((existing) => existing.id === entity.id)) {
      const duplicateIssue: ValidationIssue = {
        code: 'REFERENCE_INVALID',
        path: `/${collection}`,
        message: 'entity id already exists in this project',
        entityId: entity.id
      };
      throw new HouseValidationError([duplicateIssue]);
    }

    const candidate = structuredClone(current);
    (candidate[collection] as Entity[]).push(entity);
    validateCandidate(candidate);
    const warnings = calculateHouseWarnings(candidate);
    await this.store.writeHouseAtomic(projectId, candidate);
    return { projectId, entityId: entity.id, warnings };
  }
}
