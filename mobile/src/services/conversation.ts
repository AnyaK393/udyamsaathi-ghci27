import type { LanguageCode } from "../ui";

export type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

export function greetingMessage(fullName: string | undefined, language: LanguageCode): string {
  const name = fullName?.trim() || (language === "mr" ? "मित्र" : language === "hi" ? "दोस्त" : "friend");
  if (language === "hi") {
    return `नमस्ते ${name}! मैं उद्यमसाथी हूँ। आप कौन-सा नया व्यवसाय शुरू करना या बढ़ाना चाहते हैं?`;
  }
  if (language === "en") {
    return `Hi ${name}! I'm UdyamSaathi. What business would you like to start or grow?`;
  }
  return `नमस्कार ${name}! मी उद्यमसाथी आहे. तुम्हाला कोणता नवीन व्यवसाय सुरू करायचा आहे किंवा वाढवायचा आहे?`;
}

export function trimHistory(messages: ConversationMessage[], maxTurns = 20) {
  return messages
    .filter((m) => m.content.trim().length > 0)
    .slice(-maxTurns)
    .map(({ role, content }) => ({ role, content: content.trim() }));
}
