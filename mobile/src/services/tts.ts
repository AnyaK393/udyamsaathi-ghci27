import type { LanguageCode } from "../ui";

export function ttsCacheKey(text: string, language: LanguageCode): string {
  const input = `${language}:${text.trim()}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${language}-${(hash >>> 0).toString(16)}`;
}

export function formatTtsError(
  code: string,
  isTimeout: boolean,
  t: (mr: string, en: string, hi?: string) => string,
): string {
  if (code === "TTS_NOT_CONFIGURED")
    return t("सर्व्हरवर Sarvam आवाज सेवा जोडलेली नाही.", "Sarvam TTS is not configured on the backend.", "सर्वर पर Sarvam आवाज़ सेवा कॉन्फ़िगर नहीं है।");
  if (code === "TTS_AUTH_ERROR")
    return t("Sarvam ऑथेंटिकेशन अयशस्वी. सर्व्हर की तपासा.", "Sarvam authentication failed. Check the backend API key.", "Sarvam प्रमाणीकरण विफल रहा। सर्वर कुंजी जाँचें।");
  if (code === "TTS_QUOTA_EXCEEDED")
    return t("Sarvam मर्यादा किंवा क्रेडिट संपले आहेत. मजकूर वाचा.", "Sarvam TTS quota reached. Read the reply above.", "Sarvam TTS सीमा समाप्त हो गई है। ऊपर लिखा उत्तर पढ़ें।");
  if (code === "TTS_INVALID_INPUT")
    return t("या मजकुराचा आवाज तयार करता आला नाही. मजकूर वाचा.", "Could not synthesize this reply. Read the text above.", "इस संदेश की आवाज़ तैयार नहीं हो सकी। ऊपर लिखा संदेश पढ़ें।");
  if (code === "TTS_NETWORK_ERROR" || isTimeout)
    return t("आवाज सेवेशी संपर्क झाला नाही. मजकूर वाचा किंवा पुन्हा ऐका.", "Could not reach speech service. Read above or retry.", "आवाज़ सेवा से संपर्क नहीं हो सका। ऊपर पढ़ें या फिर प्रयास करें।");
  if (code === "TTS_PROVIDER_ERROR" || code === "AUDIO")
    return t("आवाज तयार करण्यात अडचण आली. मजकूर वाचा किंवा पुन्हा प्रयत्न करा.", "Could not play audio reply. Read above or retry.", "ऑडियो उत्तर चलाने में समस्या आई। ऊपर पढ़ें या फिर प्रयास करें।");
  return code
    ? `${t("आवाज सुरू करता आला नाही.", "Speech playback failed.", "आवाज़ नहीं चल सकी।")} (${code})`
    : t("आवाज सुरू करता आला नाही.", "Speech playback failed.", "आवाज़ नहीं चल सकी।");
}
