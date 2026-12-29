/** TextField 的參數 */
type TextFieldProps = {
  label: string;
  /** 送出表單時的欄位名稱，同時當作 input 的 id */
  name: string;
  type?: "text" | "email" | "password";
  /** 告訴瀏覽器與密碼管理器這一欄是什麼，才能正確自動填入 */
  autoComplete: string;
  defaultValue?: string;
  errors?: string[];
};

/**
 * 表單的文字欄位：標籤、輸入框與錯誤訊息
 * @param props 見 TextFieldProps
 * @returns 一組欄位；有錯誤時在下方列出，並讓螢幕報讀軟體把錯誤和輸入框連在一起
 */
export function TextField({ label, name, type = "text", autoComplete, defaultValue, errors }: TextFieldProps) {
  const errorId = `${name}-error`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        required
        aria-invalid={errors !== undefined}
        aria-describedby={errors ? errorId : undefined}
        className="rounded border border-gray-300 px-3 py-2 aria-invalid:border-red-600"
      />
      {errors && (
        <ul id={errorId} className="text-sm text-red-600 dark:text-red-400">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
