/**
 * MindBridge — GAD-7 item bank.
 *
 * Source: phqscreeners.com canonical GAD7_Hindi for India.pdf
 * (Pfizer 1999, original GAD-7 by Spitzer/Kroenke/Williams/Löwe 2006).
 * License: "अनुवादन, प्रतिलिपि तैयार करने, प्रकाशित करने और वितरण के लिये
 * अनुमति की आवश्यकता नहीं है" (no permission required to translate,
 * reproduce, publish, or distribute).
 *
 * GAD-7 has no Item-9-equivalent safety trigger. Risk module
 * lookup is PHQ-9 only.
 *
 * Father review at end-of-Phase-1A locks final wording.
 */

import { type ScreeningItemContent } from './screening-item-content';

export const GAD7_ITEMS: readonly ScreeningItemContent[] = [
  {
    index: 0,
    en: 'Feeling nervous, anxious or on edge',
    hi: 'बेचैनी, चिंता या तनाव महसूस करना',
    tag: 'nervous',
  },
  {
    index: 1,
    en: 'Not being able to stop or control worrying',
    hi: 'चिंता रोकने या नियंत्रित कर सकने में असफल रहना',
    tag: 'worry-control',
  },
  {
    index: 2,
    en: 'Worrying too much about different things',
    hi: 'विभिन्न चीज़ों के लिए बहुत ज्यादा चिंता करना',
    tag: 'worry-many',
  },
  {
    index: 3,
    en: 'Trouble relaxing',
    hi: 'आराम करने में परेशानी',
    tag: 'trouble-relaxing',
  },
  {
    index: 4,
    en: 'Being so restless that it is hard to sit still',
    hi: 'इतनी ज्यादा बेचैनी, कि स्थिर बैठना मुश्किल हो जाता है',
    tag: 'restless',
  },
  {
    index: 5,
    en: 'Becoming easily annoyed or irritable',
    hi: 'आसानी से चिढ़ना या खिजना',
    tag: 'irritable',
  },
  {
    index: 6,
    en: 'Feeling afraid as if something awful might happen',
    hi: 'डर महसूस होना कि शायद कुछ बहुत बुरा हो सकता है',
    tag: 'fear-awful',
  },
];

export const GAD7_PREAMBLE = {
  en: 'Over the last 2 weeks, how often have you been bothered by the following problems?',
  hi: 'पिछले 2 सप्ताहों के दौरान, आप निम्नलिखित समस्याओं से कितनी बार परेशान हुए?',
} as const;
