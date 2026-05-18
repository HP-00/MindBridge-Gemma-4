/**
 * Pre-recorded consent script played at the Consent onboarding screen.
 *
 * Bilingual: Hindi audio + Hindi text + English caption gloss. ASHA
 * worker plays the Hindi audio while showing the screen to the patient;
 * patient hears Hindi, can also read along on screen if literate; ASHA
 * reads the English gloss for their own reference.
 *
 * Audio file: synthesized via `scripts/generate-consent-audio.ts` using
 * Google Cloud TTS (hi-IN female, Chirp3-HD/Neural2/Wavenet tier
 * preference). Output: LINEAR16 PCM, 16 kHz mono, 0.95 speaking rate,
 * 44-byte canonical RIFF/WAVE wrapper. Bundled into the iOS app at
 * `MindBridge/consent-audio/consent-hindi-v1.wav` via a
 * PBXFileSystemSynchronizedRootGroup mirror of the lakshmi-audio
 * configuration; loaded at runtime via NativePaths.bundlePath.
 */
export const CONSENT_SCRIPT = {
  hindi:
    'नमस्ते। यह मनसेतु है — आपके मानसिक स्वास्थ्य की जाँच का एक ऐप। हम आपसे आपके मानसिक स्वास्थ्य के बारे में कुछ सवाल पूछेंगे। कृपया अपनी सुविधा से जवाब दें। आपके सभी जवाब इसी फ़ोन पर रहेंगे — कोई भी जानकारी क्लाउड पर नहीं जाएगी। यदि आप किसी सवाल का जवाब नहीं देना चाहते, तो आप उसे छोड़ सकते हैं। और अगर कोई सवाल आपको असहज लगे, या आपको थोड़ा रुकने की ज़रूरत हो, तो कृपया ASHA कार्यकर्ता को बताएं।',
  english:
    "Hello. This is MindBridge — an app for screening your mental health. We'll ask you a few questions about your mental health. Please answer at your own pace. All your answers stay on this phone — no information goes to the cloud. If you don't want to answer a question, you can skip it. And if a question feels uncomfortable, or you need to take a short break, please let the ASHA worker know.",
  audioFilename: 'consent-hindi-v1.wav',
} as const;
