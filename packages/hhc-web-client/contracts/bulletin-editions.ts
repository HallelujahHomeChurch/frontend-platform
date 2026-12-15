import type { bulletinEditions } from '../../preferences/src/index.js'
import type { BulletinEdition, BulletinTranslationTargetEdition, HhcWebClient } from '../src/client.js'
import type { components } from '../src/generated.js'

type Assert<T extends true> = T
type SharedEdition = (typeof bulletinEditions)[number]
type GeneratedSeries = components['schemas']['BulletinSeries']
type GeneratedLocale = components['schemas']['BulletinLocale']

type _GeneratedSeriesAreComplete = Assert<GeneratedSeries extends 'general' | 'children' ? true : false>
type _AllSeriesAreGenerated = Assert<'general' | 'children' extends GeneratedSeries ? true : false>
type _GeneratedLocalesAreComplete = Assert<GeneratedLocale extends 'zh-Hant' | 'zh-Hans' | 'en' ? true : false>
type _AllLocalesAreGenerated = Assert<'zh-Hant' | 'zh-Hans' | 'en' extends GeneratedLocale ? true : false>
type _SharedAcceptsEveryClientEdition = Assert<BulletinEdition extends SharedEdition ? true : false>
type _ClientAcceptsEverySharedEdition = Assert<SharedEdition extends BulletinEdition ? true : false>
type _ChildrenRejectsSimplifiedChinese = Assert<{series: 'children'; locale: 'zh-Hans'} extends BulletinEdition ? false : true>

type ClientEdition = Parameters<HhcWebClient['updateBulletinVersion']>[1]
type _AdminClientUsesCompositeEdition = Assert<ClientEdition extends BulletinEdition ? true : false>

type ExpectedTranslationTarget = 'zh-Hans' | 'en'
type _TranslationTargetsAreEditions = Assert<BulletinTranslationTargetEdition extends ExpectedTranslationTarget ? true : false>
type _EveryBulletinTargetIsAvailable = Assert<ExpectedTranslationTarget extends BulletinTranslationTargetEdition ? true : false>

// Publication remains opt-in when older callers omit the new flags.
type ExtractionInput = Parameters<HhcWebClient['startOnlineBulletinExtraction']>[2]
type UploadInput = Parameters<HhcWebClient['completeBulletinUpload']>[3]
type _ExtractionAuthorizationIsOptional = Assert<{canonicalVersion:number;retry:boolean} extends ExtractionInput ? true : false>
type _ExtractionAuthorizationIsBoolean = Assert<ExtractionInput['autoPublish'] extends boolean | undefined ? true : false>
type _UploadAuthorizationIsBoolean = Assert<UploadInput['autoPublish'] extends boolean | undefined ? true : false>
type _AutomationStatusIsAvailable = NonNullable<Awaited<ReturnType<HhcWebClient['getOnlineBulletinState']>>['automation']>

type DiscoveryInput = Parameters<HhcWebClient['listOnlineBulletinDiscovery']>[0]
type DiscoveryPage = Awaited<ReturnType<HhcWebClient['listOnlineBulletinDiscovery']>>
type _LegacyDiscovery = Assert<{series: 'general'; locale: 'zh-Hant'} extends DiscoveryInput ? true : false>
type _FilteredDiscovery = Assert<{series: 'general'; locales: ['zh-Hant', 'zh-Hans']; mode: 'online' | 'pdf'; year: number; issueNumber: number} extends DiscoveryInput ? true : false>
type _DiscoveryModes = Assert<DiscoveryInput['mode'] extends 'online' | 'pdf' | undefined ? true : false>
type _DiscoveryYears = Assert<DiscoveryPage['availableYears'] extends number[] | undefined ? true : false>
type _DiscoveryYearsOptional = Assert<{} extends Pick<DiscoveryPage, 'availableYears'> ? true : false>
