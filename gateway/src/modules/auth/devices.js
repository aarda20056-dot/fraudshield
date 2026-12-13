export function createListDevicesHandler({ store, parsePagination }) {
  return async function listMyDevices(req, res) {
    const { page, limit } = parsePagination(req.query);
    const { items, total } = await store.devices.listByUser(req.user.id, { page, limit });
    res.status(200).json({
      items: items.map(({ id, userAgent, lastSeenAt, createdAt }) => ({
        id, userAgent: userAgent ?? null, lastSeenAt, createdAt,
      })),
      page,
      limit,
      total,
    });
  };
}
