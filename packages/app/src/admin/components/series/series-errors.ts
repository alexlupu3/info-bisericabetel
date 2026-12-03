import { SERIES_ERRORS } from '@betel/shared'

// Romanian copy for the fixed series validation errors (FR-117, FR-118); the API and the
// shared validators speak English. Unknown messages are shown as they are.
const MESSAGES: Record<string, string> = {
  [SERIES_ERRORS.slugPattern]: 'Adresa poate conține doar litere mici, cifre și cratime simple.',
  [SERIES_ERRORS.slugLength]: 'Adresa trebuie să aibă între 2 și 60 de caractere.',
  [SERIES_ERRORS.slugInUse]: 'Adresa este deja folosită de altă serie.',
  [SERIES_ERRORS.slugLocked]: 'Adresa nu se mai poate schimba după publicare.',
  [SERIES_ERRORS.nameRequired]: 'Numele este obligatoriu.',
  [SERIES_ERRORS.nameLength]: 'Numele poate avea cel mult 60 de caractere.',
  [SERIES_ERRORS.descriptionLength]: 'Descrierea poate avea cel mult 5000 de caractere.',
  [SERIES_ERRORS.linkInvalid]: 'Linkul trebuie să fie o adresă http(s) completă.',
  [SERIES_ERRORS.ctaLength]: 'Textul butonului poate avea cel mult 40 de caractere.',
  [SERIES_ERRORS.ctaRequiresLink]: 'Textul butonului are nevoie de un link.',
  [SERIES_ERRORS.tooManyPerItem]: 'Un element poate face parte din cel mult 2 serii.',
  [SERIES_ERRORS.unknownSeries]: 'Una dintre seriile alese nu mai există.',
}

export function seriesErrorMessage(message: string): string {
  return MESSAGES[message] ?? message
}
