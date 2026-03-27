export async function putJsonToR2(bucket, key, data) {
  await bucket.put(key, JSON.stringify(data, null, 2), {
    httpMetadata: {
      contentType: 'application/json; charset=utf-8'
    }
  });
  return key;
}

export async function putTextToR2(bucket, key, text, contentType = 'text/plain; charset=utf-8') {
  await bucket.put(key, text, {
    httpMetadata: {
      contentType
    }
  });
  return key;
}

export async function getTextFromR2(bucket, key) {
  const obj = await bucket.get(key);
  if (!obj) return null;
  return await obj.text();
}

export async function getJsonFromR2(bucket, key) {
  const text = await getTextFromR2(bucket, key);
  if (text == null) return null;

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
