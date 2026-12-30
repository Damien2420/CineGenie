import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { sendMail } from "./mailer";

/** Mailpit 查看信件用的 API */
const MAILPIT_API_URL = "http://localhost:8025/api/v1";

it("寄出的信會送到 Mailpit，寄件人、收件人、主旨與內容都正確", async () => {
  // 每次用不同的收件人，才不會找到之前測試留下的信
  const recipient = `${randomUUID()}@example.com`;

  await sendMail({ to: recipient, subject: "請確認信箱", text: "點連結確認：https://example.com/verify" });

  const searchResponse = await fetch(`${MAILPIT_API_URL}/search?query=${encodeURIComponent(`to:${recipient}`)}`);
  const { messages } = await searchResponse.json();
  expect(messages).toHaveLength(1);

  const messageResponse = await fetch(`${MAILPIT_API_URL}/message/${messages[0].ID}`);
  const message = await messageResponse.json();
  expect(message.From).toMatchObject({ Name: "CineGenie", Address: "no-reply@example.com" });
  expect(message.To).toMatchObject([{ Address: recipient }]);
  expect(message.Subject).toBe("請確認信箱");
  expect(message.Text.trim()).toBe("點連結確認：https://example.com/verify");
});
