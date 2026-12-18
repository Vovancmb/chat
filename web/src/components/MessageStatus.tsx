// Иконки статуса сообщения (в стиле WhatsApp)
// sent    = одна серая галочка (отправлено на сервер)
// delivered = синяя двойная галочка (доставлено получателю)
// read    = зелёная double-check (прочитано)

export function SentIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#9ca3af"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block' }}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export function DeliveredIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ display: 'block' }}
    >
      <path
        fill="#3478f6"
        d="m21.2 6.39l-8.7 9.62c-.37-.28-.69-.57-1.2-.49c-.77.12-1.05 1.15-.51 1.68l1.11 1.1c.33.33 1.01.24 1.3-.09L22.8 7.6c.82-.9-.67-2.24-1.6-1.21"
      />
      <path
        fill="#3478f6"
        d="m15.2 6.21l-8.7 9.61l-.1-.01l-3.61-3.61c-1.04-1.04-2.63.55-1.58 1.6l4.59 4.58c.45.45 1.21.24 1.58-.18L16.9 7.67c.91-1.01-.79-2.47-1.7-1.46"
      />
    </svg>
  )
}

export function ReadIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#16a34a"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block' }}
    >
      <path d="M18 6 7 17l-5-5" />
      <path d="m22 10-7.5 7.5L13 16" />
    </svg>
  )
}

// Универсальный компонент: рисует нужную иконку по флагу сообщения
export function MessageStatus({ readAt, deliveredAt }: { readAt?: string | null; deliveredAt?: string | null }) {
  if (readAt) return <ReadIcon />
  if (deliveredAt) return <DeliveredIcon />
  return <SentIcon />
}
