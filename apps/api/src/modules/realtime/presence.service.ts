import { Injectable } from "@nestjs/common";

/**
 * Runtime presence is deliberately kept in memory: a user is online only while
 * at least one authenticated browser socket is connected to this API instance.
 */
@Injectable()
export class PresenceService {
  static readonly PUBLIC_INSTANCE_CAPACITY = 10;

  private readonly socketIdsByUser = new Map<string, Set<string>>();
  private readonly zoneByUser = new Map<string, string>();
  private readonly publicInstanceByUser = new Map<string, number>();
  private readonly usersByPublicInstance = new Map<number, Set<string>>();

  connect(userId: string, socketId: string) {
    const sockets = this.socketIdsByUser.get(userId) ?? new Set<string>();
    const wasOffline = sockets.size === 0;
    sockets.add(socketId);
    this.socketIdsByUser.set(userId, sockets);
    return wasOffline;
  }

  disconnect(userId: string, socketId: string) {
    const sockets = this.socketIdsByUser.get(userId);
    if (!sockets) return false;

    sockets.delete(socketId);
    if (sockets.size > 0) return false;

    this.socketIdsByUser.delete(userId);
    return true;
  }

  isOnline(userId: string) {
    return (this.socketIdsByUser.get(userId)?.size ?? 0) > 0;
  }

  onlineUserIds() {
    return [...this.socketIdsByUser.keys()];
  }

  ensurePublicInstance(userId: string, random: () => number = Math.random) {
    const existingId = this.publicInstanceByUser.get(userId);
    if (existingId !== undefined) return this.describePublicInstance(existingId);

    const availableInstanceIds = [...this.usersByPublicInstance.entries()]
      .filter(([, users]) => users.size < PresenceService.PUBLIC_INSTANCE_CAPACITY)
      .map(([instanceId]) => instanceId)
      .sort((left, right) => left - right);
    const instanceId = availableInstanceIds.length > 0
      ? availableInstanceIds[
          Math.min(
            availableInstanceIds.length - 1,
            Math.floor(Math.max(0, random()) * availableInstanceIds.length),
          )
        ]
      : this.nextPublicInstanceId();
    const users = this.usersByPublicInstance.get(instanceId) ?? new Set<string>();
    users.add(userId);
    this.usersByPublicInstance.set(instanceId, users);
    this.publicInstanceByUser.set(userId, instanceId);
    return this.describePublicInstance(instanceId);
  }

  getPublicInstance(userId: string) {
    const instanceId = this.publicInstanceByUser.get(userId);
    return instanceId === undefined
      ? undefined
      : this.describePublicInstance(instanceId);
  }

  getPublicInstanceUserIds(userId: string, candidateUserIds?: string[]) {
    const instanceId = this.ensurePublicInstance(userId).id;
    const users = this.usersByPublicInstance.get(instanceId) ?? new Set<string>();
    if (!candidateUserIds) return [...users];
    const candidates = new Set(candidateUserIds);
    return [...users].filter((id) => candidates.has(id));
  }

  reconcilePublicInstances(activeUserIds: string[]) {
    const active = new Set(activeUserIds);
    for (const userId of this.publicInstanceByUser.keys()) {
      if (!active.has(userId)) this.releasePublicInstance(userId);
    }
  }

  releasePublicInstance(userId: string) {
    const instanceId = this.publicInstanceByUser.get(userId);
    if (instanceId === undefined) return;
    this.publicInstanceByUser.delete(userId);
    const users = this.usersByPublicInstance.get(instanceId);
    users?.delete(userId);
    if (users?.size === 0) this.usersByPublicInstance.delete(instanceId);
  }

  setZone(userId: string, zone: string) {
    this.zoneByUser.set(userId, zone);
  }

  getZone(userId: string) {
    return this.zoneByUser.get(userId);
  }

  clear() {
    this.socketIdsByUser.clear();
    this.zoneByUser.clear();
    this.publicInstanceByUser.clear();
    this.usersByPublicInstance.clear();
  }

  private nextPublicInstanceId() {
    let instanceId = 1;
    while (this.usersByPublicInstance.has(instanceId)) instanceId += 1;
    return instanceId;
  }

  private describePublicInstance(instanceId: number) {
    return {
      id: instanceId,
      label: `${instanceId}区`,
      capacity: PresenceService.PUBLIC_INSTANCE_CAPACITY,
      occupancy: this.usersByPublicInstance.get(instanceId)?.size ?? 0,
    };
  }
}
