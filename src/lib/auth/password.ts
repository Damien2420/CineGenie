import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** 存進資料庫的雜湊字串開頭，用來辨識演算法；以後換演算法時，舊資料仍認得出來 */
const PASSWORD_HASH_ALGORITHM = "scrypt";

/**
 * scrypt 參數，採用 OWASP Password Storage Cheat Sheet 的最低建議值
 * - cost（N）：CPU 與記憶體成本，必須是 2 的次方
 * - blockSize（r）：每次運算的區塊大小
 * - parallelization（p）：可平行計算的份數
 * 一次雜湊約需 128 × N × r = 128 MiB 記憶體
 */
const SCRYPT_PARAMETERS = {
  cost: 2 ** 17,
  blockSize: 8,
  parallelization: 1,
} as const;

/** 鹽值長度（位元組）：每組密碼各自隨機產生，讓相同密碼的雜湊也不同 */
const SALT_LENGTH_BYTES = 16;

/** 雜湊結果長度（位元組） */
const DERIVED_KEY_LENGTH_BYTES = 64;

/**
 * 用 scrypt 從密碼與鹽值算出金鑰
 * 自己包一層 Promise，而不用 util.promisify：promisify 後的型別會漏掉 options 參數
 * @param password 使用者輸入的明文密碼
 * @param salt 鹽值
 * @param keyLength 要產生的金鑰長度（位元組）
 * @param parameters scrypt 的 N、r、p
 * @returns 算出的金鑰
 */
function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  parameters: { cost: number; blockSize: number; parallelization: number },
): Promise<Buffer> {
  const options: ScryptOptions = {
    N: parameters.cost,
    r: parameters.blockSize,
    p: parameters.parallelization,
    // Node 預設最多只讓 scrypt 用 32 MiB，N = 2^17 需要約 128 MiB，所以要放寬（留兩倍空間）
    maxmem: 2 * 128 * parameters.cost * parameters.blockSize,
  };

  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
      } else {
        resolve(derivedKey);
      }
    });
  });
}

/**
 * 把明文密碼轉成可以存進資料庫的雜湊字串
 * 格式：scrypt$N$r$p$鹽值(base64)$雜湊(base64)。參數跟著存，以後調高參數時舊密碼仍能驗證
 * @param password 使用者輸入的明文密碼
 * @returns 雜湊字串
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH_BYTES);
  const derivedKey = await deriveKey(password, salt, DERIVED_KEY_LENGTH_BYTES, SCRYPT_PARAMETERS);

  return [
    PASSWORD_HASH_ALGORITHM,
    SCRYPT_PARAMETERS.cost,
    SCRYPT_PARAMETERS.blockSize,
    SCRYPT_PARAMETERS.parallelization,
    salt.toString("base64"),
    derivedKey.toString("base64"),
  ].join("$");
}

/**
 * 檢查明文密碼是否與資料庫的雜湊相符
 * @param password 使用者輸入的明文密碼
 * @param storedHash hashPassword 產生、存在資料庫的雜湊字串
 * @returns 相符回傳 true，不符回傳 false
 * @throws {Error} storedHash 格式不正確時（代表資料有誤，不是使用者輸入錯誤）
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  const [algorithm, costText, blockSizeText, parallelizationText, saltBase64, hashBase64] = parts;
  if (parts.length !== 6 || algorithm !== PASSWORD_HASH_ALGORITHM) {
    throw new Error("密碼雜湊格式不正確");
  }

  const expectedKey = Buffer.from(hashBase64, "base64");
  const derivedKey = await deriveKey(password, Buffer.from(saltBase64, "base64"), expectedKey.length, {
    cost: Number(costText),
    blockSize: Number(blockSizeText),
    parallelization: Number(parallelizationText),
  });

  // 不用 === 比較：一般比較遇到第一個不同的位元組就停，花費的時間會洩漏「前面猜對幾個」；
  // timingSafeEqual 不論內容都花一樣的時間
  return timingSafeEqual(derivedKey, expectedKey);
}
