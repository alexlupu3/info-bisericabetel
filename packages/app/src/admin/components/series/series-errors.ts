import { SERIES_ERRORS, SERIES_THEME_ERRORS } from '@betel/shared'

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
  [SERIES_ERRORS.featuredUnknown]: 'Unul dintre elementele recomandate nu mai există.',
  [SERIES_ERRORS.featuredMember]: 'Un element recomandat face deja parte din serie.',
  [SERIES_ERRORS.featuredTooMany]: 'O serie poate avea cel mult 12 elemente recomandate.',
  [SERIES_THEME_ERRORS.format]: 'Culoarea trebuie scrisă ca #rrggbb, de exemplu #1b5e3c.',
  [SERIES_THEME_ERRORS.lightBackground]: 'Fundalul pentru modul luminos este prea apropiat de culoarea cardurilor.',
  [SERIES_THEME_ERRORS.lightText]: 'Textul pentru modul luminos nu se citește destul de bine pe fundal.',
  [SERIES_THEME_ERRORS.darkBackground]: 'Fundalul pentru modul întunecat este prea apropiat de culoarea cardurilor.',
  [SERIES_THEME_ERRORS.darkText]: 'Textul pentru modul întunecat nu se citește destul de bine pe fundal.',
}

export function seriesErrorMessage(message: string): string {
  return MESSAGES[message] ?? message
}
