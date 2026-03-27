export async function d1Exec(db, sql, params = []) {
  return db.prepare(sql).bind(...params).run();
}

export async function d1First(db, sql, params = []) {
  return db.prepare(sql).bind(...params).first();
}

export async function d1All(db, sql, params = []) {
  const result = await db.prepare(sql).bind(...params).all();
  return result?.results || [];
}
