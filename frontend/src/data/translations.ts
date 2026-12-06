import type { LangCode } from '@/types/app'

export const DISEASE_CLASSES = [
  'Actinic keratosis',
  'Atopic Dermatitis',
  'Benign keratosis',
  'Dermatofibroma',
  'Melanocytic nevus',
  'Melanoma',
  'Squamous cell carcinoma',
  'Tinea Ringworm Candidiasis',
  'Vascular lesion',
] as const

export type DiseaseClassName = (typeof DISEASE_CLASSES)[number]

export interface DiseaseTranslation {
  name: string
  info: string
  precautions: string[]
}

export interface TranslationBundle {
  ui: {
    // Dashboard KPIs
    totalScans: string
    highRiskAlerts: string
    savedPrescriptions: string
    savedDoctors: string
    viewHistory: string
    findDoctors: string

    // Scan workspace
    scanWorkspaceTitle: string
    scanWorkspaceSubtitle: string
    noGateNote: string
    uploadTitle: string
    uploadSubtitle: string
    dropPrompt: string
    dragActive: string
    browseFiles: string
    openCamera: string
    closeCamera: string
    capturePhoto: string
    switchCamera: string
    clearPhoto: string
    cropGuideLabel: string
    cropGuideHint: string
    fileTypeError: string
    cameraError: string
    qualityTitle: string
    qualityChecking: string
    qualityGood: string
    qualityTooDark: string
    qualityTooBright: string
    qualityLowContrast: string
    qualityBlurry: string

    // Red flags
    redFlagHeading: string
    redFlagSubheading: string
    redFlagBleeding: string
    redFlagGrowing: string
    redFlagPainFever: string

    // Analyze button & states
    analyzeButton: string
    analyzingTitle: string
    analyzingSubtitle: string
    scanDisclaimer: string
    emptyResultsTitle: string
    emptyResultsBody: string
    analyzeErrorFallback: string

    // Risk tiers
    riskHighTitle: string
    riskHighSub: string
    riskModerateTitle: string
    riskModerateSub: string
    riskLowTitle: string
    riskLowSub: string
    riskEscalatedByRedFlags: string
    bccReminder: string
    findBestDermCta: string

    // Grad-CAM
    gradCamTitle: string
    gradCamSubtitle: string
    modeSideBySide: string
    modeOverlay: string
    cropLabel: string
    heatmapLabel: string
    overlayOpacityLabel: string

    // Results breakdown & doctor summary
    topMatchLabel: string
    scoresTitle: string
    showAllScores: string
    showTop3Scores: string
    aboutCondition: string
    precautionsTitle: string
    precautionsWarning: string
    printSummary: string
    savedToVaultBadge: string
    savingToVault: string
    printTitle: string
    printPatientLabel: string
    printDateLabel: string
    printRedFlagsLabel: string
    printNoneLabel: string
    printGeneratedBy: string

    // Dermatologist finder
    doctorsTitle: string
    doctorsSubtitle: string
    searchCityPlaceholder: string
    searchCityBtn: string
    useGpsBtn: string
    locatingGps: string
    searchingPlaces: string
    filterAll: string
    filterDermatologists: string
    filterHospitals: string
    filterNearest: string
    savedDoctorsHeading: string
    noSavedDoctors: string
    resultsHeading: string
    noResultsYet: string
    noFilteredResults: string
    skinBadge: string
    hospitalBadge: string
    kmAway: string
    callBtn: string
    directionsBtn: string
    saveDoctorBtn: string
    savedDoctorBtn: string
    removeDoctorBtn: string
    toggleMapShow: string
    toggleMapHide: string
    mapOfflineFallback: string
    openGoogleMapsFallback: string
    gpsDeniedError: string
    cityRequiredError: string

    // History & Lost-Prescription Vault
    historyPageTitle: string
    historyPageSubtitle: string
    tabScans: string
    tabPrescriptions: string
    searchScansPlaceholder: string
    filterRiskAll: string
    filterRiskHigh: string
    filterRiskModerate: string
    filterRiskLow: string
    noScansTitle: string
    noScansBody: string
    redFlagsNoted: string
    attachPrescriptionBtn: string
    deleteScanBtn: string
    rxSafetyBannerTitle: string
    rxSafetyBannerBody: string
    addRxBtn: string
    searchRxPlaceholder: string
    noRxTitle: string
    noRxBody: string
    rxFormTitle: string
    rxDoctorName: string
    rxClinicName: string
    rxVisitDate: string
    rxCondition: string
    rxFollowUpDate: string
    rxNotes: string
    rxMedsHeading: string
    addMedicationRow: string
    medName: string
    medDosage: string
    medFrequency: string
    medDuration: string
    medInstructions: string
    saveRxBtn: string
    savingRx: string
    cancelBtn: string
    deleteRxBtn: string
    printRxBtn: string
    linkedScanLabel: string
    followUpLabel: string
    rxValidationError: string

    // Model info
    modelTitle: string
    modelSubtitle: string
    valAccuracyLabel: string
    macroF1Label: string
    classesCountLabel: string
    metricsTableTitle: string
    colCondition: string
    colPrecision: string
    colRecall: string
    colF1: string
    colNotes: string
    matrixTitle: string
    matrixSubtitle: string
    matrixAxisHint: string
    limitationsTitle: string
    limitationsItems: string[]
    legacyLinkLabel: string
    modelFetchError: string
    loadingLabel: string
    retryBtn: string
  }
  diseases: Record<DiseaseClassName, DiseaseTranslation>
}

export const TRANSLATIONS: Record<LangCode, TranslationBundle> = {
  en: {
    ui: {
      totalScans: 'Total Scans',
      highRiskAlerts: 'High-Risk Alerts',
      savedPrescriptions: 'Saved Prescriptions',
      savedDoctors: 'Saved Doctors',
      viewHistory: 'Open Vault',
      findDoctors: 'Find Dermatologist',

      scanWorkspaceTitle: 'Instant Skin Spot Check',
      scanWorkspaceSubtitle:
        'Upload or capture a close-up photo with the spot centered in the 224×224 guide. Results appear in one tap.',
      noGateNote: 'No city or GPS required to scan',
      uploadTitle: 'Photo or Live Camera',
      uploadSubtitle: 'Clear, well-lit close-up of the skin area (JPG or PNG)',
      dropPrompt: 'Drop a skin photo here, or choose an option below',
      dragActive: 'Release to place photo into the 224×224 guide',
      browseFiles: 'Upload JPG / PNG',
      openCamera: 'Use Camera',
      closeCamera: 'Close Camera',
      capturePhoto: 'Capture Photo',
      switchCamera: 'Flip Camera',
      clearPhoto: 'Remove',
      cropGuideLabel: '224×224 AI Crop Zone',
      cropGuideHint: 'Center the skin spot inside the dashed square',
      fileTypeError: 'Please choose a JPG or PNG image file.',
      cameraError: 'Camera access was blocked or unavailable. You can upload a photo instead.',
      qualityTitle: 'Center-Crop Quality Check',
      qualityChecking: 'Checking lighting and focus inside the square...',
      qualityGood: 'Good lighting and focus inside the 224×224 frame.',
      qualityTooDark: 'Center area looks dark — move to brighter, even light.',
      qualityTooBright: 'Center area is overexposed — avoid harsh glare or direct flash.',
      qualityLowContrast: 'Low detail contrast — move slightly closer so the spot fills the square.',
      qualityBlurry: 'Center area looks slightly blurry — hold steady and tap to focus.',

      redFlagHeading: 'Quick Safety Check (Optional)',
      redFlagSubheading:
        'Check any symptom you notice. Any checked item flags this scan as High Risk for prompt medical review.',
      redFlagBleeding: 'Bleeding or oozing',
      redFlagGrowing: 'Growing or changing fast',
      redFlagPainFever: 'Severe pain, warmth, or fever',

      analyzeButton: 'Analyze Skin Spot',
      analyzingTitle: 'Analyzing skin pattern & attention map...',
      analyzingSubtitle: 'Running EfficientNet-B0 with Grad-CAM visual explanation',
      scanDisclaimer:
        'Screening aid only — not a medical diagnosis. Always consult a qualified dermatologist for concerning spots.',
      emptyResultsTitle: 'Ready for 1-Tap Skin Screening',
      emptyResultsBody:
        'Add a photo on the left and press "Analyze Skin Spot" to view risk level, AI attention heatmap, and clinical care steps.',
      analyzeErrorFallback: 'Could not analyze the image. Make sure the backend server is running and try again.',

      riskHighTitle: 'High Risk — See a Dermatologist Soon',
      riskHighSub:
        'This pattern or your checked symptoms warrant timely evaluation by a skin specialist.',
      riskModerateTitle: 'Moderate / Uncertain — Retake or Consult a Doctor',
      riskModerateSub:
        'The AI confidence is moderate or split between classes. Retake in bright light or ask a clinician.',
      riskLowTitle: 'Low Risk — Routine Skin Awareness',
      riskLowSub:
        'Top pattern appears lower risk, though visual AI cannot rule out every condition.',
      riskEscalatedByRedFlags:
        'Escalated to High Risk because you reported urgent warning symptoms.',
      bccReminder:
        'Important: Unseen conditions such as Basal Cell Carcinoma (BCC) or deep lesions are not in this 9-class model — see a doctor if a spot worries you or fails to heal.',
      findBestDermCta: 'Find Best Dermatologist',

      gradCamTitle: 'AI Visual Explanation (Grad-CAM)',
      gradCamSubtitle: 'See which pixels inside the 224×224 crop influenced the prediction.',
      modeSideBySide: 'Side-by-Side',
      modeOverlay: 'Overlay Slider',
      cropLabel: '224×224 Crop',
      heatmapLabel: 'AI Attention Heatmap',
      overlayOpacityLabel: 'Heatmap Opacity',

      topMatchLabel: 'Closest visual pattern',
      scoresTitle: 'Model Pattern Breakdown',
      showAllScores: 'Show all 9 scores',
      showTop3Scores: 'Show top 3 only',
      aboutCondition: 'What this generally means',
      precautionsTitle: 'General Precautions & Next Steps',
      precautionsWarning: 'Discuss these precautions with a doctor before relying on them.',
      printSummary: 'Print / Save Doctor Summary',
      savedToVaultBadge: 'Saved to your History Vault',
      savingToVault: 'Saving scan to your vault...',
      printTitle: 'DermaAI Clinical Screening Summary',
      printPatientLabel: 'Patient',
      printDateLabel: 'Date & Time',
      printRedFlagsLabel: 'Reported Warning Symptoms',
      printNoneLabel: 'None reported',
      printGeneratedBy: 'Generated by DermaAI Clinical Screening Assistant (not a formal diagnosis).',

      doctorsTitle: 'Dermatologist & Skin-Checkup Finder',
      doctorsSubtitle:
        'Only verified dermatologists, skin clinics, and hospitals with dermatology checkups are shown — strictly matched and sorted by distance from your location.',
      searchCityPlaceholder: 'Enter city or area (e.g., Bengaluru, Mumbai, Pune)',
      searchCityBtn: 'Search City',
      useGpsBtn: 'Use My GPS',
      locatingGps: 'Getting GPS...',
      searchingPlaces: 'Matching dermatologists within distance...',
      filterAll: 'Nearest Dermatology First',
      filterDermatologists: 'Skin Clinics Only',
      filterHospitals: 'Hospitals w/ Dermatology',
      filterNearest: 'Nearest First',
      savedDoctorsHeading: 'Saved My Doctors',
      noSavedDoctors: 'No saved doctors yet. Tap "Save Doctor" on any result below for 1-tap access.',
      resultsHeading: 'Matched Dermatology Clinics & Hospitals',
      noResultsYet: 'Use GPS or enter a city above to match verified dermatologists and dermatology hospitals by distance.',
      noFilteredResults: 'No dermatology places matched this sub-filter or radius. Try expanding the distance radius above.',
      skinBadge: 'Dermatology Clinic',
      hospitalBadge: 'Hospital · Dermatology Dept',
      kmAway: 'km away',
      callBtn: 'Call',
      directionsBtn: 'Directions',
      saveDoctorBtn: 'Save Doctor',
      savedDoctorBtn: 'Saved',
      removeDoctorBtn: 'Remove',
      toggleMapShow: 'Show Map',
      toggleMapHide: 'Hide Map',
      mapOfflineFallback:
        'Interactive map tiles could not load offline. Use Google Maps Directions on any card below.',
      openGoogleMapsFallback: 'Open Dermatologists in Google Maps',
      gpsDeniedError: 'Location permission denied or unavailable. Enter your city name instead.',
      cityRequiredError: 'Please enter a city or area name to search.',

      historyPageTitle: 'Scan History & Prescription Vault',
      historyPageSubtitle:
        'Review past skin screenings and keep every dermatologist prescription safely backed up so lost paper slips never erase your treatment.',
      tabScans: 'Upload & Scan History',
      tabPrescriptions: 'Medication & Prescription Vault',
      searchScansPlaceholder: 'Search scans by condition, red flag, or notes...',
      filterRiskAll: 'All Risks',
      filterRiskHigh: 'High Risk',
      filterRiskModerate: 'Moderate',
      filterRiskLow: 'Low Risk',
      noScansTitle: 'No skin scans saved yet',
      noScansBody: 'Your analyzed scans will automatically appear here with risk level and timestamps.',
      redFlagsNoted: 'Red flags noted',
      attachPrescriptionBtn: 'Attach Prescription',
      deleteScanBtn: 'Delete',
      rxSafetyBannerTitle: 'Lost-Prescription Safety Net',
      rxSafetyBannerBody:
        'Log your dermatologist’s medications, dosage, duration, and follow-up date here. Everything stays securely attached to your account.',
      addRxBtn: 'Add Prescribed Medication',
      searchRxPlaceholder: 'Search by medicine, doctor, clinic, or date...',
      noRxTitle: 'No prescriptions saved yet',
      noRxBody:
        'Save your dermatologist prescriptions here so you never lose dosage instructions or medicine names.',
      rxFormTitle: 'Save Dermatologist Prescription',
      rxDoctorName: 'Doctor Name *',
      rxClinicName: 'Clinic / Hospital Name',
      rxVisitDate: 'Visit Date *',
      rxCondition: 'Condition Treated',
      rxFollowUpDate: 'Follow-up Date',
      rxNotes: 'Clinical Notes & Care Advice',
      rxMedsHeading: 'Prescribed Medications',
      addMedicationRow: '+ Add Another Medicine',
      medName: 'Medicine Name *',
      medDosage: 'Dosage / Strength',
      medFrequency: 'Frequency (e.g., Twice daily)',
      medDuration: 'Duration (e.g., 14 days)',
      medInstructions: 'Special Instructions (e.g., Apply thin layer after bath)',
      saveRxBtn: 'Save Prescription',
      savingRx: 'Saving...',
      cancelBtn: 'Cancel',
      deleteRxBtn: 'Delete',
      printRxBtn: 'Print Rx',
      linkedScanLabel: 'Linked Scan',
      followUpLabel: 'Follow-up',
      rxValidationError: 'Please enter the doctor name, visit date, and at least one medicine name.',

      modelTitle: 'AI Model Performance & Safety Limits',
      modelSubtitle:
        'Transparent validation benchmarks for the 9-class EfficientNet-B0 skin screening model.',
      valAccuracyLabel: 'Validation Accuracy',
      macroF1Label: 'Macro F1 Score',
      classesCountLabel: 'Supported Classes',
      metricsTableTitle: 'Per-Class Validation Metrics',
      colCondition: 'Condition',
      colPrecision: 'Precision',
      colRecall: 'Recall',
      colF1: 'F1 Score',
      colNotes: 'Clinical Summary',
      matrixTitle: '9×9 Validation Confusion Matrix',
      matrixSubtitle: 'Rows represent true dermatologist labels; columns represent model predictions.',
      matrixAxisHint: 'True (row) vs Predicted (column)',
      limitationsTitle: 'Important Clinical Limitations',
      limitationsItems: [
        'Trained on 9 specific skin lesion categories; conditions outside these 9 (such as Basal Cell Carcinoma, drug rashes, or infections like herpes zoster) cannot be identified directly.',
        'Skin tone diversity, hair, shadows, pen marks, and camera blur can reduce accuracy.',
        'Actinic keratosis and Squamous cell carcinoma share visual overlap — either requires prompt in-person examination.',
        'This tool supports awareness and triage only and never replaces dermoscopy or biopsy.',
      ],
      legacyLinkLabel: 'Open Legacy Classic View (/legacy)',
      modelFetchError: 'Could not load model performance metrics from the server.',
      loadingLabel: 'Loading model validation data...',
      retryBtn: 'Retry',
    },
    diseases: {
      'Actinic keratosis': {
        name: 'Actinic Keratosis',
        info: 'Rough, scaly patch caused by long-term sun exposure. It can sometimes progress into squamous cell carcinoma if untreated.',
        precautions: [
          'Use broad-spectrum sunscreen of SPF 30 or higher daily and reapply regularly.',
          'Cover exposed skin with protective clothing and a wide-brimmed hat, and limit sun between 11 am and 3 pm.',
          'Avoid sunbeds and artificial tanning lamps.',
          'Check your skin regularly for new rough patches.',
          'See a doctor promptly about new patches, patches on the lips, or ones that bleed, grow, or become tender.',
        ],
      },
      'Atopic Dermatitis': {
        name: 'Atopic Dermatitis (Eczema)',
        info: 'A common form of eczema causing dry, itchy, inflamed skin that tends to flare up. It is not contagious.',
        precautions: [
          'Moisturise gently with a fragrance-free emollient at least twice a day.',
          'Avoid scratching, harsh soaps, and known personal triggers.',
          'Keep away from open flames or lit cigarettes if using paraffin-based emollients, as residue on fabric catches fire easily.',
          'Seek urgent medical care if the rash is oozing, blistered, very painful, swollen, spreading fast, or accompanied by fever.',
        ],
      },
      'Benign keratosis': {
        name: 'Benign Keratosis',
        info: 'A non-cancerous skin growth, such as a seborrhoeic keratosis, that becomes more common with age.',
        precautions: [
          'Do not cut, burn, squeeze, or try to remove the growth yourself.',
          'Avoid scratching or rubbing it against tight clothing.',
          'See a doctor if it grows, changes colour or shape, bleeds, itches, or hurts.',
        ],
      },
      Dermatofibroma: {
        name: 'Dermatofibroma',
        info: 'A small, firm, harmless fibrous bump in the skin, commonly appearing on the lower legs.',
        precautions: [
          'Do not cut, burn, squeeze, or try to remove it yourself.',
          'Take extra care when shaving around the bump so it does not nick or bleed.',
          'See a doctor if it grows, changes colour or shape, bleeds, itches, or hurts.',
        ],
      },
      'Melanocytic nevus': {
        name: 'Melanocytic Nevus (Mole)',
        info: 'An ordinary mole made of pigment-producing skin cells. Usually harmless, though new or changing moles should be checked.',
        precautions: [
          'Use sunscreen of SPF 30 or higher and reapply when outdoors.',
          'Cover up with clothing and a hat, and limit direct midday sun from 11 am to 3 pm.',
          'Avoid sunbeds and sunlamps.',
          'Check your moles regularly for asymmetry, irregular borders, multiple colours, or size changes.',
          'Do not cut, burn, squeeze, or remove a mole yourself, and see a doctor if it changes, bleeds, itches, or hurts.',
        ],
      },
      Melanoma: {
        name: 'Melanoma',
        info: 'A serious form of skin cancer that can spread to other parts of the body. Early specialist evaluation and treatment are critical.',
        precautions: [
          'See a dermatologist as soon as possible and follow their recommended examination and treatment plan.',
          'Do not cut, burn, squeeze, or attempt to remove the lesion yourself.',
          'Do not rely on home remedies or herbal pastes.',
          'Protect your skin with SPF 30+ sunscreen, hats, and shade, and avoid sunbeds completely.',
        ],
      },
      'Squamous cell carcinoma': {
        name: 'Squamous Cell Carcinoma',
        info: 'A common type of skin cancer that requires timely medical diagnosis and treatment by a dermatologist.',
        precautions: [
          'See a dermatologist soon and follow the prescribed clinical treatment plan.',
          'Do not cut, burn, squeeze, or attempt to remove the spot yourself.',
          'Do not rely on home remedies.',
          'Use SPF 30+ sunscreen, protective clothing, and avoid midday sun (11 am–3 pm) and sunbeds.',
        ],
      },
      'Tinea Ringworm Candidiasis': {
        name: 'Tinea / Ringworm / Candidiasis',
        info: 'Superficial fungal or yeast infections of the skin. Ringworm is caused by a fungus, not a worm.',
        precautions: [
          'Ask a doctor or pharmacist about targeted antifungal treatment and start early.',
          'Do not share towels, combs, razors, or bedsheets, and wash them regularly in hot water.',
          'Avoid scratching the rash to prevent spreading it to other areas.',
          'See a doctor if it affects the scalp or nails, does not improve, or if you have diabetes or lowered immunity.',
        ],
      },
      'Vascular lesion': {
        name: 'Vascular Lesion',
        info: 'A mark or spot formed by clustered blood vessels, such as a cherry angioma. Many are harmless.',
        precautions: [
          'Do not cut, burn, squeeze, or try to remove it yourself.',
          'Protect it from knocks and scratches; if it bleeds, press firmly with a clean cloth.',
          'See a doctor if it bleeds repeatedly, grows quickly, or changes appearance.',
        ],
      },
    },
  },
  hi: {
    ui: {
      totalScans: 'कुल स्कैन',
      highRiskAlerts: 'उच्च जोखिम अलर्ट',
      savedPrescriptions: 'सहेजे गए नुस्खे',
      savedDoctors: 'सहेजे गए डॉक्टर',
      viewHistory: 'वॉल्ट खोलें',
      findDoctors: 'त्वचा रोग विशेषज्ञ खोजें',

      scanWorkspaceTitle: 'त्वरित त्वचा जांच',
      scanWorkspaceSubtitle:
        'त्वचा के दाग को 224×224 फ्रेम के बीच में रखकर फ़ोटो अपलोड या कैप्चर करें। एक टैप में परिणाम पाएं।',
      noGateNote: 'स्कैन करने के लिए शहर या GPS की आवश्यकता नहीं है',
      uploadTitle: 'फ़ोटो अपलोड या लाइव कैमरा',
      uploadSubtitle: 'साफ़ और अच्छी रोशनी में नज़दीकी फ़ोटो (JPG या PNG)',
      dropPrompt: 'यहाँ त्वचा की फ़ोटो छोड़ें, या नीचे से विकल्प चुनें',
      dragActive: '224×224 गाइड में फ़ोटो रखने के लिए छोड़ें',
      browseFiles: 'JPG / PNG अपलोड करें',
      openCamera: 'कैमरा खोलें',
      closeCamera: 'कैमरा बंद करें',
      capturePhoto: 'फ़ोटो खींचें',
      switchCamera: 'कैमरा बदलें',
      clearPhoto: 'हटाएं',
      cropGuideLabel: '224×224 AI क्रॉप क्षेत्र',
      cropGuideHint: 'त्वचा के दाग को इस डैश वर्ग के ठीक बीच में रखें',
      fileTypeError: 'कृपया केवल JPG या PNG छवि फ़ाइल चुनें।',
      cameraError: 'कैमरा उपलब्ध नहीं है या अनुमति नहीं मिली। कृपया फ़ोटो अपलोड करें।',
      qualityTitle: 'केंद्र-भाग गुणवत्ता जांच',
      qualityChecking: 'वर्ग के अंदर रोशनी और फोकस की जांच हो रही है...',
      qualityGood: '224×224 फ्रेम के अंदर रोशनी और फोकस ठीक है।',
      qualityTooDark: 'बीच का हिस्सा अंधेरा है — अधिक रोशनी वाली जगह पर जाएं।',
      qualityTooBright: 'बीच में बहुत तेज चमक है — सीधी फ्लैश या चकाचौंध से बचें।',
      qualityLowContrast: 'विवरण स्पष्ट नहीं है — कैमरा थोड़ा करीब लाएं ताकि दाग वर्ग भर दे।',
      qualityBlurry: 'बीच का हिस्सा हल्का धुंधला है — हाथ स्थिर रखें और फोकस करें।',

      redFlagHeading: 'त्वरित सुरक्षा जांच (वैकल्पिक)',
      redFlagSubheading:
        'यदि इनमें से कोई लक्षण है तो चुनें। कोई भी विकल्प चुनने पर डॉक्टर को शीघ्र दिखाने के लिए इसे उच्च जोखिम माना जाएगा।',
      redFlagBleeding: 'खून या पानी/मवाद निकलना',
      redFlagGrowing: 'तेज़ी से बढ़ना या आकार/रंग बदलना',
      redFlagPainFever: 'तेज़ दर्द, गर्माहट या बुखार',

      analyzeButton: 'त्वचा की जांच करें',
      analyzingTitle: 'त्वचा पैटर्न और ध्यान मानचित्र का विश्लेषण हो रहा है...',
      analyzingSubtitle: 'Grad-CAM दृश्य व्याख्या के साथ EfficientNet-B0 चल रहा है',
      scanDisclaimer:
        'यह केवल प्रारंभिक स्क्रीनिंग सहायता है — चिकित्सा निदान नहीं। संदेहास्पद दाग के लिए त्वचा विशेषज्ञ से जरूर मिलें।',
      emptyResultsTitle: '1-टैप त्वचा स्क्रीनिंग के लिए तैयार',
      emptyResultsBody:
        'बाईं ओर फ़ोटो जोड़ें और जोखिम स्तर, AI हीटमैप तथा सावधानियां देखने के लिए "त्वचा की जांच करें" दबाएं।',
      analyzeErrorFallback: 'फ़ोटो का विश्लेषण नहीं हो सका। कृपया जांचें कि बैकएंड सर्वर चल रहा है।',

      riskHighTitle: 'उच्च जोखिम — जल्द त्वचा विशेषज्ञ को दिखाएं',
      riskHighSub:
        'यह पैटर्न या आपके चुने गए लक्षण समय पर त्वचा रोग विशेषज्ञ द्वारा जांच की मांग करते हैं।',
      riskModerateTitle: 'मध्यम / अनिश्चित — दोबारा फ़ोटो लें या डॉक्टर से पूछें',
      riskModerateSub:
        'AI का विश्वास मध्यम है या श्रेणियों के बीच बंटा है। तेज रोशनी में दोबारा जांचें या डॉक्टर से परामर्श लें।',
      riskLowTitle: 'कम जोखिम — नियमित त्वचा सावधानी',
      riskLowSub:
        'शीर्ष पैटर्न कम जोखिम वाला दिखता है, लेकिन AI हर त्वचा रोग की पहचान नहीं कर सकता।',
      riskEscalatedByRedFlags:
        'आपने चेतावनी लक्षण चुने हैं, इसलिए इसे उच्च जोखिम में बदला गया है।',
      bccReminder:
        'महत्वपूर्ण: बेसल सेल कार्सिनोमा (BCC) जैसी कुछ स्थितियां इस 9-वर्ग मॉडल में शामिल नहीं हैं — यदि कोई दाग ठीक न हो या चिंता हो तो डॉक्टर को दिखाएं।',
      findBestDermCta: 'सर्वश्रेष्ठ त्वचा विशेषज्ञ खोजें',

      gradCamTitle: 'AI दृश्य व्याख्या (Grad-CAM)',
      gradCamSubtitle: 'देखें कि 224×224 क्रॉप के किन हिस्सों ने परिणाम को प्रभावित किया।',
      modeSideBySide: 'आमने-सामने',
      modeOverlay: 'ओवरले स्लाइडर',
      cropLabel: '224×224 क्रॉप',
      heatmapLabel: 'AI ध्यान हीटमैप',
      overlayOpacityLabel: 'हीटमैप पारदर्शिता',

      topMatchLabel: 'निकटतम दृश्य पैटर्न',
      scoresTitle: 'मॉडल पैटर्न विवरण',
      showAllScores: 'सभी 9 स्कोर दिखाएं',
      showTop3Scores: 'केवल शीर्ष 3 दिखाएं',
      aboutCondition: 'सामान्य जानकारी',
      precautionsTitle: 'सामान्य सावधानियां और अगले कदम',
      precautionsWarning: 'इन सावधानियों पर निर्भर रहने से पहले डॉक्टर से सलाह अवश्य लें।',
      printSummary: 'डॉक्टर सारांश प्रिंट / सहेजें',
      savedToVaultBadge: 'आपके इतिहास वॉल्ट में सहेजा गया',
      savingToVault: 'वॉल्ट में सहेजा जा रहा है...',
      printTitle: 'DermaAI क्लिनिकल स्क्रीनिंग सारांश',
      printPatientLabel: 'मरीज',
      printDateLabel: 'दिनांक और समय',
      printRedFlagsLabel: 'दर्ज चेतावनी लक्षण',
      printNoneLabel: 'कोई नहीं',
      printGeneratedBy: 'DermaAI द्वारा तैयार स्क्रीनिंग सारांश (यह औपचारिक निदान नहीं है)।',

      doctorsTitle: 'त्वचा विशेषज्ञ और डर्मेटोलॉजी अस्पताल खोजक',
      doctorsSubtitle:
        'यहाँ केवल सत्यापित त्वचा विशेषज्ञ, स्किन क्लिनिक और डर्मेटोलॉजी जांच वाले अस्पताल दूरी के अनुसार दिखाए जाते हैं — सामान्य अस्पताल नहीं।',
      searchCityPlaceholder: 'शहर या क्षेत्र लिखें (जैसे: दिल्ली, मुंबई, बेंगलुरु)',
      searchCityBtn: 'शहर खोजें',
      useGpsBtn: 'मेरा GPS उपयोग करें',
      locatingGps: 'GPS प्राप्त हो रहा है...',
      searchingPlaces: 'दूरी के अनुसार त्वचा विशेषज्ञ खोजे जा रहे हैं...',
      filterAll: 'सबसे नजदीकी डर्मेटोलॉजी',
      filterDermatologists: 'केवल स्किन क्लिनिक',
      filterHospitals: 'डर्मेटोलॉजी वाले अस्पताल',
      filterNearest: 'सबसे नजदीकी पहले',
      savedDoctorsHeading: 'मेरे सहेजे गए डॉक्टर',
      noSavedDoctors: 'अभी कोई डॉक्टर सहेजा नहीं गया है। त्वरित पहुंच के लिए नीचे "डॉक्टर सहेजें" दबाएं।',
      resultsHeading: 'दूरी से मिलान किए गए डर्मेटोलॉजी केंद्र',
      noResultsYet: 'अपने स्थान के अनुसार डर्मेटोलॉजी क्लिनिक और अस्पताल खोजने के लिए ऊपर GPS चुनें या शहर लिखें।',
      noFilteredResults: 'इस दूरी या फ़िल्टर में कोई डर्मेटोलॉजी केंद्र नहीं मिला। कृपया दूरी का दायरा बढ़ाएं।',
      skinBadge: 'स्किन / डर्मेटोलॉजी क्लिनिक',
      hospitalBadge: 'अस्पताल · डर्मेटोलॉजी विभाग',
      kmAway: 'किमी दूर',
      callBtn: 'कॉल करें',
      directionsBtn: 'दिशा-निर्देश',
      saveDoctorBtn: 'डॉक्टर सहेजें',
      savedDoctorBtn: 'सहेजा गया',
      removeDoctorBtn: 'हटाएं',
      toggleMapShow: 'मानचित्र दिखाएं',
      toggleMapHide: 'मानचित्र छिपाएं',
      mapOfflineFallback:
        'ऑफ़लाइन होने के कारण मानचित्र टाइल्स लोड नहीं हो सकीं। नीचे दिए Google Maps लिंक का उपयोग करें।',
      openGoogleMapsFallback: 'Google Maps में त्वचा विशेषज्ञ खोलें',
      gpsDeniedError: 'स्थान की अनुमति अस्वीकार की गई। कृपया अपने शहर का नाम दर्ज करें।',
      cityRequiredError: 'खोजने के लिए कृपया शहर या क्षेत्र का नाम लिखें।',

      historyPageTitle: 'स्कैन इतिहास और नुस्खा वॉल्ट',
      historyPageSubtitle:
        'पिछली त्वचा जांच देखें और डॉक्टर की हर दवा व पर्ची को सुरक्षित रखें ताकि कागज़ खोने पर भी आपका इलाज याद रहे।',
      tabScans: 'अपलोड और स्कैन इतिहास',
      tabPrescriptions: 'दवा और नुस्खा वॉल्ट',
      searchScansPlaceholder: 'स्थिति, चेतावनी लक्षण या नोट्स से खोजें...',
      filterRiskAll: 'सभी जोखिम',
      filterRiskHigh: 'उच्च जोखिम',
      filterRiskModerate: 'मध्यम',
      filterRiskLow: 'कम जोखिम',
      noScansTitle: 'अभी कोई स्कैन सहेजा नहीं गया है',
      noScansBody: 'आपके विश्लेषित स्कैन जोखिम स्तर और समय के साथ यहाँ अपने आप दिखाई देंगे।',
      redFlagsNoted: 'चेतावनी लक्षण दर्ज',
      attachPrescriptionBtn: 'नुस्खा जोड़ें',
      deleteScanBtn: 'हटाएं',
      rxSafetyBannerTitle: 'खोई पर्ची से सुरक्षा कवच',
      rxSafetyBannerBody:
        'यहाँ अपने त्वचा विशेषज्ञ द्वारा लिखी दवाइयां, खुराक, अवधि और अगली जांच की तारीख सहेजें। यह हमेशा आपके खाते में सुरक्षित रहेगा।',
      addRxBtn: 'लिखी हुई दवा जोड़ें',
      searchRxPlaceholder: 'दवा, डॉक्टर, क्लिनिक या तारीख से खोजें...',
      noRxTitle: 'अभी कोई नुस्खा सहेजा नहीं गया है',
      noRxBody: 'दवाइयों के नाम और खुराक हमेशा सुरक्षित रखने के लिए यहाँ पर्ची दर्ज करें।',
      rxFormTitle: 'त्वचा विशेषज्ञ का नुस्खा सहेजें',
      rxDoctorName: 'डॉक्टर का नाम *',
      rxClinicName: 'क्लिनिक / अस्पताल का नाम',
      rxVisitDate: 'जांच की तारीख *',
      rxCondition: 'इलाज की स्थिति',
      rxFollowUpDate: 'अगली जांच की तारीख',
      rxNotes: 'चिकित्सा नोट्स और सलाह',
      rxMedsHeading: 'लिखी गई दवाइयां',
      addMedicationRow: '+ एक और दवा जोड़ें',
      medName: 'दवा का नाम *',
      medDosage: 'खुराक / शक्ति',
      medFrequency: 'कितनी बार (जैसे: दिन में दो बार)',
      medDuration: 'अवधि (जैसे: 14 दिन)',
      medInstructions: 'विशेष निर्देश (जैसे: नहाने के बाद पतली परत लगाएं)',
      saveRxBtn: 'नुस्खा सहेजें',
      savingRx: 'सहेजा जा रहा है...',
      cancelBtn: 'रद्द करें',
      deleteRxBtn: 'हटाएं',
      printRxBtn: 'प्रिंट करें',
      linkedScanLabel: 'जुड़ा स्कैन',
      followUpLabel: 'अगली मुलाकात',
      rxValidationError: 'कृपया डॉक्टर का नाम, जांच की तारीख और कम से कम एक दवा का नाम दर्ज करें।',

      modelTitle: 'AI मॉडल प्रदर्शन और सुरक्षा सीमाएं',
      modelSubtitle: '9-वर्ग EfficientNet-B0 त्वचा स्क्रीनिंग मॉडल के पारदर्शी सत्यापन आंकड़े।',
      valAccuracyLabel: 'सत्यापन सटीकता',
      macroF1Label: 'मैक्रो F1 स्कोर',
      classesCountLabel: 'समर्थित श्रेणियां',
      metricsTableTitle: 'प्रत्येक श्रेणी के सत्यापन आंकड़े',
      colCondition: 'त्वचा स्थिति',
      colPrecision: 'प्रिसिजन',
      colRecall: 'रिकॉल',
      colF1: 'F1 स्कोर',
      colNotes: 'संक्षिप्त विवरण',
      matrixTitle: '9×9 सत्यापन कन्फ्यूजन मैट्रिक्स',
      matrixSubtitle: 'पंक्तियां वास्तविक लेबल हैं; कॉलम मॉडल की भविष्यवाणी दर्शाते हैं।',
      matrixAxisHint: 'वास्तविक (पंक्ति) बनाम अनुमानित (कॉलम)',
      limitationsTitle: 'महत्वपूर्ण क्लिनिकल सीमाएं',
      limitationsItems: [
        'यह मॉडल केवल 9 त्वचा श्रेणियों पर प्रशिक्षित है; इसके बाहर की स्थितियां (जैसे बेसल सेल कार्सिनोमा या अन्य संक्रमण) सीधे पहचानी नहीं जा सकतीं।',
        'त्वचा के रंग की विविधता, बाल, छाया, पेन के निशान और धुंधलापन सटीकता को प्रभावित कर सकते हैं।',
        'Actinic keratosis और Squamous cell carcinoma आपस में मिलते-जुलते दिख सकते हैं — दोनों में डॉक्टर की प्रत्यक्ष जांच जरूरी है।',
        'यह उपकरण केवल जागरूकता और प्रारंभिक जांच के लिए है, डर्मोस्कोपी या बायोप्सी का विकल्प नहीं है।',
      ],
      legacyLinkLabel: 'क्लासिक व्यू खोलें (/legacy)',
      modelFetchError: 'सर्वर से मॉडल प्रदर्शन आंकड़े लोड नहीं हो सके।',
      loadingLabel: 'मॉडल डेटा लोड हो रहा है...',
      retryBtn: 'पुनः प्रयास करें',
    },
    diseases: {
      'Actinic keratosis': {
        name: 'एक्टिनिक केराटोसिस',
        info: 'लंबे समय तक धूप में रहने से होने वाला खुरदरा, पपड़ीदार धब्बा। समय पर इलाज न हो तो यह स्क्वैमस सेल कार्सिनोमा में बदल सकता है।',
        precautions: [
          'रोजाना SPF 30 या उससे अधिक वाला सनस्क्रीन लगाएं और हर कुछ घंटों में दोबारा लगाएं।',
          'कपड़ों और टोपी से त्वचा ढकें तथा सुबह 11 बजे से दोपहर 3 बजे तक तेज धूप से बचें।',
          'सनबेड और टैनिंग लैंप का उपयोग न करें।',
          'नए खुरदरे धब्बों के लिए अपनी त्वचा की नियमित जांच करें।',
          'यदि होंठों पर धब्बा हो, नया उभार बने, या खून निकले, बढ़े या दर्द हो तो तुरंत डॉक्टर को दिखाएं।',
        ],
      },
      'Atopic Dermatitis': {
        name: 'एटोपिक डर्मेटाइटिस (एक्जिमा)',
        info: 'एक्जिमा का एक सामान्य रूप जिसमें त्वचा सूखी, खुजलीदार और सूजी हुई हो जाती है। यह संक्रामक नहीं है।',
        precautions: [
          'दिन में कम से कम दो बार बिना खुशबू वाले मॉइस्चराइज़र (इमोलिएंट) से त्वचा को नम रखें।',
          'खुजलाने, तेज साबुन और अपने ज्ञात एलर्जी कारणों से बचें।',
          'पैराफिन युक्त क्रीम कपड़ों पर लगने से आग जल्दी पकड़ सकती है, इसलिए खुली आंच से दूर रहें।',
          'यदि दाने से पानी/मवाद बहे, छाले पड़ें, तेज दर्द या सूजन हो, तेजी से फैले या बुखार आए तो तुरंत डॉक्टर के पास जाएं।',
        ],
      },
      'Benign keratosis': {
        name: 'बिनाइन केराटोसिस (हानिरहित उभार)',
        info: 'त्वचा पर होने वाली एक हानिरहित (गैर-कैंसर) वृद्धि, जैसे सेबोरिक केराटोसिस, जो उम्र के साथ आम होती है।',
        precautions: [
          'इसे खुद से काटने, जलाने, दबाने या हटाने की कोशिश बिल्कुल न करें।',
          'इसे खुजलाने या तंग कपड़ों से रगड़ खाने से बचाएं।',
          'यदि यह बढ़े, रंग या आकार बदले, खून निकले, खुजली या दर्द हो तो डॉक्टर को दिखाएं।',
        ],
      },
      Dermatofibroma: {
        name: 'डर्मेटोफाइब्रोमा',
        info: 'त्वचा में एक छोटी, सख्त और हानिरहित गांठ, जो अक्सर पैरों पर देखी जाती है।',
        precautions: [
          'इसे खुद से काटने, जलाने, दबाने या निकालने की कोशिश न करें।',
          'इसके आसपास शेविंग करते समय विशेष सावधानी रखें ताकि कट न लगे।',
          'यदि यह बढ़े, रंग या आकार बदले, खून निकले, खुजली या दर्द हो तो डॉक्टर को दिखाएं।',
        ],
      },
      'Melanocytic nevus': {
        name: 'मेलानोसाइटिक नेवस (सामान्य तिल)',
        info: 'त्वचा की रंग बनाने वाली कोशिकाओं का सामान्य तिल। आमतौर पर हानिरहित होता है, लेकिन बदलाव दिखने पर जांच करानी चाहिए।',
        precautions: [
          'बाहर निकलते समय SPF 30 या उससे अधिक सनस्क्रीन लगाएं और नियमित रूप से दोहराएं।',
          'सुबह 11 बजे से दोपहर 3 बजे के बीच धूप से बचाव के लिए कपड़े और टोपी पहनें।',
          'सनबेड और सनलैंप से दूर रहें।',
          'अपने तिलों के आकार, किनारे, रंग या मोटाई में बदलाव पर नियमित नजर रखें।',
          'तिल को खुद न काटें या हटाएं; यदि यह बढ़े, रंग बदले, खून निकले, खुजली या दर्द हो तो डॉक्टर को दिखाएं।',
        ],
      },
      Melanoma: {
        name: 'मेलेनोमा',
        info: 'एक गंभीर त्वचा कैंसर जो शरीर के अन्य हिस्सों में फैल सकता है। समय रहते विशेषज्ञ से जांच और इलाज बहुत जरूरी है।',
        precautions: [
          'जितनी जल्दी हो सके त्वचा रोग विशेषज्ञ (डर्मेटोलॉजिस्ट) को दिखाएं और उपचार योजना का पालन करें।',
          'इसे खुद से काटने, जलाने, दबाने या हटाने की कोशिश बिल्कुल न करें।',
          'किसी घरेलू नुस्खे या बिना जांचे लेप पर भरोसा न करें।',
          'SPF 30+ सनस्क्रीन, टोपी और कपड़ों से धूप से बचाव करें तथा सनबेड से पूरी तरह बचें।',
        ],
      },
      'Squamous cell carcinoma': {
        name: 'स्क्वैमस सेल कार्सिनोमा',
        info: 'एक सामान्य त्वचा कैंसर जिसे त्वचा विशेषज्ञ द्वारा समय पर चिकित्सीय जांच और उपचार की आवश्यकता होती है।',
        precautions: [
          'जल्द ही त्वचा रोग विशेषज्ञ से मिलें और निर्धारित इलाज का पालन करें।',
          'इसे खुद से काटने, जलाने, दबाने या हटाने की कोशिश न करें।',
          'घरेलू उपचार पर निर्भर न रहें।',
          'SPF 30+ सनस्क्रीन और ढके हुए कपड़ों से धूप से बचें, तथा दोपहर 11–3 बजे की तेज धूप और सनबेड से दूर रहें।',
        ],
      },
      'Tinea Ringworm Candidiasis': {
        name: 'दाद / फंगल / कैंडिडा संक्रमण',
        info: 'त्वचा का सतही फंगल या यीस्ट संक्रमण। दाद (रिंगवर्म) कीड़े से नहीं, बल्कि फफूंद (फंगस) से होता है।',
        precautions: [
          'डॉक्टर या फार्मासिस्ट से सही एंटी-फंगल दवा के बारे में पूछें और समय पर इलाज शुरू करें।',
          'तौलिया, कंघी, रेजर या चादरें साझा न करें और उन्हें गर्म पानी से नियमित धोएं।',
          'संक्रमण फैलने से रोकने के लिए दाने को न खुजलाएं।',
          'यदि यह सिर की त्वचा या नाखूनों में हो, ठीक न हो रहा हो, या आपको मधुमेह/कमजोर रोग प्रतिरोधक क्षमता हो तो डॉक्टर को दिखाएं।',
        ],
      },
      'Vascular lesion': {
        name: 'वैस्कुलर लीजन (रक्त वाहिका निशान)',
        info: 'रक्त वाहिकाओं के गुच्छे से बना निशान, जैसे चेरी एंजियोमा। इनमें से अधिकतर हानिरहित होते हैं।',
        precautions: [
          'इसे खुद से काटने, जलाने, दबाने या हटाने की कोशिश न करें।',
          'चोट और खरोंच से बचाएं; यदि खून निकले तो साफ कपड़े से हल्का दबाव डालकर रोकें।',
          'यदि बार-बार खून निकले, तेजी से बढ़े या रूप बदले तो डॉक्टर को दिखाएं।',
        ],
      },
    },
  },
  kn: {
    ui: {
      totalScans: 'ಒಟ್ಟು ಸ್ಕ್ಯಾನ್‌ಗಳು',
      highRiskAlerts: 'ಹೆಚ್ಚಿನ ಅಪಾಯದ ಎಚ್ಚರಿಕೆಗಳು',
      savedPrescriptions: 'ಉಳಿಸಿದ ಚೀಟಿಗಳು',
      savedDoctors: 'ಉಳಿಸಿದ ವೈದ್ಯರು',
      viewHistory: 'ವಾಲ್ಟ್ ತೆರೆಯಿರಿ',
      findDoctors: 'ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಹುಡುಕಿ',

      scanWorkspaceTitle: 'ತ್ವರಿತ ಚರ್ಮ ತಪಾಸಣೆ',
      scanWorkspaceSubtitle:
        'ಚರ್ಮದ ಗುರುತನ್ನು 224×224 ಚೌಕದ ಮಧ್ಯದಲ್ಲಿ ಇರಿಸಿ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಸೆರೆಹಿಡಿಯಿರಿ. ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ಫಲಿತಾಂಶ ಪಡೆಯಿರಿ.',
      noGateNote: 'ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ನಗರ ಅಥವಾ GPS ಅಗತ್ಯವಿಲ್ಲ',
      uploadTitle: 'ಫೋಟೋ ಅಥವಾ ಲೈವ್ ಕ್ಯಾಮೆರಾ',
      uploadSubtitle: 'ಸ್ಪಷ್ಟ ಮತ್ತು ಉತ್ತಮ ಬೆಳಕಿನಲ್ಲಿ ಹತ್ತಿರದ ಫೋಟೋ (JPG ಅಥವಾ PNG)',
      dropPrompt: 'ಚರ್ಮದ ಫೋಟೋವನ್ನು ಇಲ್ಲಿ ಬಿಡಿ, ಅಥವಾ ಕೆಳಗಿನ ಆಯ್ಕೆ ಬಳಸಿ',
      dragActive: '224×224 ಚೌಕದಲ್ಲಿ ಫೋಟೋ ಇರಿಸಲು ಬಿಡಿ',
      browseFiles: 'JPG / PNG ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
      openCamera: 'ಕ್ಯಾಮೆರಾ ಬಳಸಿ',
      closeCamera: 'ಕ್ಯಾಮೆರಾ ಮುಚ್ಚಿ',
      capturePhoto: 'ಫೋಟೋ ತೆಗೆಯಿರಿ',
      switchCamera: 'ಕ್ಯಾಮೆರಾ ಬದಲಿಸಿ',
      clearPhoto: 'ತೆಗೆದುಹಾಕಿ',
      cropGuideLabel: '224×224 AI ಕ್ರಾಪ್ ವಲಯ',
      cropGuideHint: 'ಚರ್ಮದ ಕಲೆಯನ್ನು ಈ ಚೌಕದ ಮಧ್ಯದಲ್ಲಿ ಇರಿಸಿ',
      fileTypeError: 'ದಯವಿಟ್ಟು JPG ಅಥವಾ PNG ಚಿತ್ರ ಫೈಲ್ ಮಾತ್ರ ಆಯ್ಕೆಮಾಡಿ.',
      cameraError: 'ಕ್ಯಾಮೆರಾ ಪ್ರವೇಶ ಲಭ್ಯವಿಲ್ಲ ಅಥವಾ ತಡೆಯಲಾಗಿದೆ. ಬದಲಾಗಿ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
      qualityTitle: 'ಮಧ್ಯಭಾಗದ ಗುಣಮಟ್ಟ ಪರೀಕ್ಷೆ',
      qualityChecking: 'ಚೌಕದ ಒಳಗಿನ ಬೆಳಕು ಮತ್ತು ಫೋಕಸ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
      qualityGood: '224×224 ಚೌಕದ ಒಳಗೆ ಬೆಳಕು ಮತ್ತು ಸ್ಪಷ್ಟತೆ ಉತ್ತಮವಾಗಿದೆ.',
      qualityTooDark: 'ಮಧ್ಯಭಾಗ ಕತ್ತಲೆಯಾಗಿದೆ — ಹೆಚ್ಚು ಬೆಳಕಿರುವ ಸ್ಥಳಕ್ಕೆ ತೆರಳಿ.',
      qualityTooBright: 'ಮಧ್ಯಭಾಗದಲ್ಲಿ ಅತಿಯಾದ ಬೆಳಕು ಇದೆ — ನೇರ ಫ್ಲ್ಯಾಶ್ ತಪ್ಪಿಸಿ.',
      qualityLowContrast: 'ವಿವರಗಳು ಮಂದವಾಗಿವೆ — ಗುರುತು ಚೌಕ ತುಂಬುವಂತೆ ಸ್ವಲ್ಪ ಹತ್ತಿರ ಹಿಡಿಯಿರಿ.',
      qualityBlurry: 'ಮಧ್ಯಭಾಗ ಸ್ವಲ್ಪ ಮಸುಕಾಗಿದೆ — ಕೈ ಅಲುಗಾಡಿಸದೆ ಫೋಕಸ್ ಮಾಡಿ.',

      redFlagHeading: 'ತ್ವರಿತ ಸುರಕ್ಷತಾ ಪರಿಶೀಲನೆ (ಐಚ್ಛಿಕ)',
      redFlagSubheading:
        'ಈ ಲಕ್ಷಣಗಳಲ್ಲಿ ಯಾವುದಾದರೂ ಕಂಡುಬಂದರೆ ಗುರುತಿಸಿ. ಯಾವುದೇ ಆಯ್ಕೆಯು ತಕ್ಷಣ ವೈದ್ಯರ ಭೇಟಿಗಾಗಿ ಹೆಚ್ಚಿನ ಅಪಾಯವೆಂದು ಸೂಚಿಸುತ್ತದೆ.',
      redFlagBleeding: 'ರಕ್ತಸ್ರಾವ ಅಥವಾ ಕೀವು/ದ್ರವ ಸೋರಿಕೆ',
      redFlagGrowing: 'ವೇಗವಾಗಿ ಬೆಳೆಯುವುದು ಅಥವಾ ಬದಲಾಗುವುದು',
      redFlagPainFever: 'ತೀವ್ರ ನೋವು, ಬಿಸಿ ಅಥವಾ ಜ್ವರ',

      analyzeButton: 'ಚರ್ಮದ ಗುರುತು ವಿಶ್ಲೇಷಿಸಿ',
      analyzingTitle: 'ಚರ್ಮದ ಮಾದರಿ ಮತ್ತು AI ಗಮನ ನಕ್ಷೆ ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...',
      analyzingSubtitle: 'Grad-CAM ದೃಶ್ಯ ವಿವರಣೆಯೊಂದಿಗೆ EfficientNet-B0 ಚಾಲನೆಯಲ್ಲಿದೆ',
      scanDisclaimer:
        'ಇದು ಪ್ರಾಥಮಿಕ ಪರಿಶೀಲನಾ ಸಹಾಯಕ ಮಾತ್ರ — ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯವಲ್ಲ. ಅನುಮಾನಾಸ್ಪದ ಕಲೆಗಳಿಗೆ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
      emptyResultsTitle: '1-ಟ್ಯಾಪ್ ಚರ್ಮ ತಪಾಸಣೆಗೆ ಸಿದ್ಧ',
      emptyResultsBody:
        'ಎಡಭಾಗದಲ್ಲಿ ಫೋಟೋ ಸೇರಿಸಿ ಮತ್ತು ಅಪಾಯದ ಮಟ್ಟ, AI ಹೀಟ್‌ಮ್ಯಾಪ್ ಹಾಗೂ ಮುನ್ನೆಚ್ಚರಿಕೆಗಳನ್ನು ನೋಡಲು "ಚರ್ಮದ ಗುರುತು ವಿಶ್ಲೇಷಿಸಿ" ಒತ್ತಿರಿ.',
      analyzeErrorFallback: 'ಚಿತ್ರವನ್ನು ವಿಶ್ಲೇಷಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಬ್ಯಾಕೆಂಡ್ ಸರ್ವರ್ ಚಾಲನೆಯಲ್ಲಿದೆಯೇ ಪರಿಶೀಲಿಸಿ.',

      riskHighTitle: 'ಹೆಚ್ಚಿನ ಅಪಾಯ — ಶೀಘ್ರವೇ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ',
      riskHighSub:
        'ಈ ಮಾದರಿ ಅಥವಾ ನೀವು ಗುರುತಿಸಿದ ಲಕ್ಷಣಗಳಿಗೆ ತಜ್ಞ ವೈದ್ಯರಿಂದ ತ್ವರಿತ ತಪಾಸಣೆ ಅಗತ್ಯವಿದೆ.',
      riskModerateTitle: 'ಮಧ್ಯಮ / ಅನಿಶ್ಚಿತ — ಮರುಚಿತ್ರ ತೆಗೆಯಿರಿ ಅಥವಾ ವೈದ್ಯರನ್ನು ಕೇಳಿ',
      riskModerateSub:
        'AI ವಿಶ್ವಾಸ ಮಧ್ಯಮವಾಗಿದೆ ಅಥವಾ ವರ್ಗಗಳ ನಡುವೆ ಹಂಚಲಾಗಿದೆ. ಉತ್ತಮ ಬೆಳಕಿನಲ್ಲಿ ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ವೈದ್ಯರನ್ನು ಸಂಪರ್ಕಿಸಿ.',
      riskLowTitle: 'ಕಡಿಮೆ ಅಪಾಯ — ಸಾಮಾನ್ಯ ಚರ್ಮ ಕಾಳಜಿ',
      riskLowSub:
        'ಪ್ರಮುಖ ಮಾದರಿ ಕಡಿಮೆ ಅಪಾಯದಂತೆ ಕಾಣುತ್ತದೆ, ಆದರೆ AI ಎಲ್ಲಾ ಚರ್ಮ ರೋಗಗಳನ್ನು ಪತ್ತೆಹಚ್ಚಲು ಸಾಧ್ಯವಿಲ್ಲ.',
      riskEscalatedByRedFlags:
        'ನೀವು ಎಚ್ಚರಿಕೆಯ ಲಕ್ಷಣಗಳನ್ನು ಗುರುತಿಸಿರುವುದರಿಂದ ಇದನ್ನು ಹೆಚ್ಚಿನ ಅಪಾಯಕ್ಕೆ ಏರಿಸಲಾಗಿದೆ.',
      bccReminder:
        'ಮುಖ್ಯ ಸೂಚನೆ: ಬೇಸಲ್ ಸೆಲ್ ಕಾರ್ಸಿನೋಮಾ (BCC) ನಂತಹ ಕೆಲವು ಸ್ಥಿತಿಗಳು ಈ 9-ವರ್ಗಗಳ ಮಾದರಿಯಲ್ಲಿ ಸೇರಿಲ್ಲ — ಗುರುತು ವಾಸಿಯಾಗದಿದ್ದರೆ ಅಥವಾ ಚಿಂತೆ ಇದ್ದರೆ ವೈದ್ಯರನ್ನು ನೋಡಿ.',
      findBestDermCta: 'ಉತ್ತಮ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಹುಡುಕಿ',

      gradCamTitle: 'AI ದೃಶ್ಯ ವಿವರಣೆ (Grad-CAM)',
      gradCamSubtitle: '224×224 ಚೌಕದ ಯಾವ ಭಾಗಗಳು AI ನಿರ್ಧಾರಕ್ಕೆ ಕಾರಣವಾದವು ಎಂಬುದನ್ನು ನೋಡಿ.',
      modeSideBySide: 'ಪಕ್ಕ-ಪಕ್ಕದಲ್ಲಿ',
      modeOverlay: 'ಓವರ್‌ಲೇ ಸ್ಲೈಡರ್',
      cropLabel: '224×224 ಕ್ರಾಪ್',
      heatmapLabel: 'AI ಗಮನ ಹೀಟ್‌ಮ್ಯಾಪ್',
      overlayOpacityLabel: 'ಹೀಟ್‌ಮ್ಯಾಪ್ ಪಾರದರ್ಶಕತೆ',

      topMatchLabel: 'ಸಮೀಪದ ದೃಶ್ಯ ಮಾದರಿ',
      scoresTitle: 'ಮಾದರಿ ವರ್ಗಗಳ ವಿವರ',
      showAllScores: 'ಎಲ್ಲಾ 9 ಅಂಕಗಳನ್ನು ತೋರಿಸಿ',
      showTop3Scores: 'ಮೇಲಿನ 3 ಮಾತ್ರ ತೋರಿಸಿ',
      aboutCondition: 'ಸಾಮಾನ್ಯ ಮಾಹಿತಿ',
      precautionsTitle: 'ಸಾಮಾನ್ಯ ಮುನ್ನೆಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಮುಂದಿನ ಹಂತಗಳು',
      precautionsWarning: 'ಈ ಮುನ್ನೆಚ್ಚರಿಕೆಗಳನ್ನು ಅನುಸರಿಸುವ ಮೊದಲು ವೈದ್ಯರ ಸಲಹೆ ಪಡೆಯಿರಿ.',
      printSummary: 'ವೈದ್ಯರ ಸಾರಾಂಶ ಮುದ್ರಿಸಿ / ಉಳಿಸಿ',
      savedToVaultBadge: 'ನಿಮ್ಮ ಇತಿಹಾಸ ವಾಲ್ಟ್‌ಗೆ ಉಳಿಸಲಾಗಿದೆ',
      savingToVault: 'ವಾಲ್ಟ್‌ಗೆ ಉಳಿಸಲಾಗುತ್ತಿದೆ...',
      printTitle: 'DermaAI ಕ್ಲಿನಿಕಲ್ ತಪಾಸಣಾ ಸಾರಾಂಶ',
      printPatientLabel: 'ರೋಗಿ',
      printDateLabel: 'ದಿನಾಂಕ ಮತ್ತು ಸಮಯ',
      printRedFlagsLabel: 'ವರದಿ ಮಾಡಿದ ಎಚ್ಚರಿಕೆ ಲಕ್ಷಣಗಳು',
      printNoneLabel: 'ಯಾವುದೂ ಇಲ್ಲ',
      printGeneratedBy: 'DermaAI ತಪಾಸಣಾ ಸಹಾಯಕದಿಂದ ರಚಿಸಲಾಗಿದೆ (ಇದು ಅಧಿಕೃತ ರೋಗನಿರ್ಣಯವಲ್ಲ).',

      doctorsTitle: 'ಚರ್ಮರೋಗ ತಜ್ಞರು ಮತ್ತು ಡರ್ಮಟಾಲಜಿ ಆಸ್ಪತ್ರೆ ಶೋಧಕ',
      doctorsSubtitle:
        'ಇಲ್ಲಿ ಕೇವಲ ಪರಿಶೀಲಿಸಿದ ಚರ್ಮರೋಗ ತಜ್ಞರು, ಸ್ಕಿನ್ ಕ್ಲಿನಿಕ್‌ಗಳು ಮತ್ತು ಡರ್ಮಟಾಲಜಿ ತಪಾಸಣೆ ಇರುವ ಆಸ್ಪತ್ರೆಗಳು ಮಾತ್ರ ದೂರದ ಪ್ರಕಾರ ಕಾಣಿಸುತ್ತವೆ.',
      searchCityPlaceholder: 'ನಗರ ಅಥವಾ ಪ್ರದೇಶ ನಮೂದಿಸಿ (ಉದಾ: ಬೆಂಗಳೂರು, ಮೈಸೂರು)',
      searchCityBtn: 'ನಗರ ಹುಡುಕಿ',
      useGpsBtn: 'ನನ್ನ GPS ಬಳಸಿ',
      locatingGps: 'GPS ಪಡೆಯಲಾಗುತ್ತಿದೆ...',
      searchingPlaces: 'ದೂರದ ಪ್ರಕಾರ ಚರ್ಮ ತಜ್ಞರನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ...',
      filterAll: 'ಅತ್ಯಂತ ಹತ್ತಿರದ ಡರ್ಮಟಾಲಜಿ',
      filterDermatologists: 'ಸ್ಕಿನ್ ಕ್ಲಿನಿಕ್ ಮಾತ್ರ',
      filterHospitals: 'ಡರ್ಮಟಾಲಜಿ ಆಸ್ಪತ್ರೆಗಳು',
      filterNearest: 'ಅತ್ಯಂತ ಹತ್ತಿರದವು ಮೊದಲು',
      savedDoctorsHeading: 'ನನ್ನ ಉಳಿಸಿದ ವೈದ್ಯರು',
      noSavedDoctors: 'ಇನ್ನೂ ಯಾವುದೇ ವೈದ್ಯರನ್ನು ಉಳಿಸಿಲ್ಲ. ಸುಲಭ ಪ್ರವೇಶಕ್ಕಾಗಿ ಕೆಳಗೆ "ವೈದ್ಯರನ್ನು ಉಳಿಸಿ" ಒತ್ತಿರಿ.',
      resultsHeading: 'ದೂರದ ಪ್ರಕಾರ ಹೊಂದಾಣಿಕೆಯಾದ ಚರ್ಮರೋಗ ಕೇಂದ್ರಗಳು',
      noResultsYet: 'ನಿಮ್ಮ ಸ್ಥಳದ ದೂರಕ್ಕೆ ಅನುಗುಣವಾಗಿ ಚರ್ಮ ತಜ್ಞರನ್ನು ಹುಡುಕಲು GPS ಬಳಸಿ ಅಥವಾ ನಗರದ ಹೆಸರು ನಮೂದಿಸಿ.',
      noFilteredResults: 'ಈ ವ್ಯಾಪ್ತಿ ಅಥವಾ ಫಿಲ್ಟರ್‌ನಲ್ಲಿ ಚರ್ಮರೋಗ ಕೇಂದ್ರಗಳು ಸಿಗಲಿಲ್ಲ. ದೂರದ ವ್ಯಾಪ್ತಿಯನ್ನು ಹೆಚ್ಚಿಸಿ.',
      skinBadge: 'ಡರ್ಮಟಾಲಜಿ ಕ್ಲಿನಿಕ್',
      hospitalBadge: 'ಆಸ್ಪತ್ರೆ · ಚರ್ಮರೋಗ ವಿಭಾಗ',
      kmAway: 'ಕಿ.ಮೀ ದೂರ',
      callBtn: 'ಕರೆ ಮಾಡಿ',
      directionsBtn: 'ದಾರಿ ತೋರಿಸಿ',
      saveDoctorBtn: 'ವೈದ್ಯರನ್ನು ಉಳಿಸಿ',
      savedDoctorBtn: 'ಉಳಿಸಲಾಗಿದೆ',
      removeDoctorBtn: 'ತೆಗೆಯಿರಿ',
      toggleMapShow: 'ನಕ್ಷೆ ತೋರಿಸಿ',
      toggleMapHide: 'ನಕ್ಷೆ ಮರೆಮಾಡಿ',
      mapOfflineFallback:
        'ಆಫ್‌ಲೈನ್ ಕಾರಣ ನಕ್ಷೆ ಲೋಡ್ ಆಗಲಿಲ್ಲ. ಕೆಳಗಿನ Google Maps ಲಿಂಕ್ ಬಳಸಿ.',
      openGoogleMapsFallback: 'Google Maps ನಲ್ಲಿ ಚರ್ಮ ತಜ್ಞರನ್ನು ತೆರೆಯಿರಿ',
      gpsDeniedError: 'ಸ್ಥಳ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ನಗರದ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',
      cityRequiredError: 'ಹುಡುಕಲು ದಯವಿಟ್ಟು ನಗರ ಅಥವಾ ಪ್ರದೇಶದ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',

      historyPageTitle: 'ಸ್ಕ್ಯಾನ್ ಇತಿಹಾಸ ಮತ್ತು ಔಷಧ ಚೀಟಿ ವಾಲ್ಟ್',
      historyPageSubtitle:
        'ಹಿಂದಿನ ಚರ್ಮ ತಪಾಸಣೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ ಮತ್ತು ವೈದ್ಯರ ಪ್ರತಿ ಚೀಟಿ ಹಾಗೂ ಔಷಧ ವಿವರಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಿ — ಕಾಗದದ ಚೀಟಿ ಕಳೆದುಹೋದರೂ ಚಿಂತೆಯಿಲ್ಲ.',
      tabScans: 'ಅಪ್‌ಲೋಡ್ ಮತ್ತು ಸ್ಕ್ಯಾನ್ ಇತಿಹಾಸ',
      tabPrescriptions: 'ಔಷಧ ಮತ್ತು ಚೀಟಿ ವಾಲ್ಟ್',
      searchScansPlaceholder: 'ಸ್ಥಿತಿ, ಎಚ್ಚರಿಕೆ ಲಕ್ಷಣ ಅಥವಾ ಟಿಪ್ಪಣಿ ಮೂಲಕ ಹುಡುಕಿ...',
      filterRiskAll: 'ಎಲ್ಲಾ ಅಪಾಯಗಳು',
      filterRiskHigh: 'ಹೆಚ್ಚಿನ ಅಪಾಯ',
      filterRiskModerate: 'ಮಧ್ಯಮ',
      filterRiskLow: 'ಕಡಿಮೆ ಅಪಾಯ',
      noScansTitle: 'ಇನ್ನೂ ಯಾವುದೇ ಸ್ಕ್ಯಾನ್ ಉಳಿಸಲಾಗಿಲ್ಲ',
      noScansBody: 'ನೀವು ವಿಶ್ಲೇಷಿಸಿದ ಸ್ಕ್ಯಾನ್‌ಗಳು ಅಪಾಯದ ಮಟ್ಟ ಮತ್ತು ಸಮಯದೊಂದಿಗೆ ಇಲ್ಲಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಕಾಣಿಸುತ್ತವೆ.',
      redFlagsNoted: 'ಎಚ್ಚರಿಕೆ ಲಕ್ಷಣಗಳು',
      attachPrescriptionBtn: 'ಚೀಟಿ ಲಗತ್ತಿಸಿ',
      deleteScanBtn: 'ಅಳಿಸಿ',
      rxSafetyBannerTitle: 'ಕಳೆದುಹೋದ ಚೀಟಿ ಸುರಕ್ಷತಾ ಕವಚ',
      rxSafetyBannerBody:
        'ನಿಮ್ಮ ಚರ್ಮರೋಗ ತಜ್ಞರು ನೀಡಿದ ಔಷಧಿಗಳು, ಪ್ರಮಾಣ, ಅವಧಿ ಮತ್ತು ಮುಂದಿನ ಭೇಟಿ ದಿನಾಂಕವನ್ನು ಇಲ್ಲಿ ಉಳಿಸಿ. ಇದು ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಶಾಶ್ವತವಾಗಿ ಸುರಕ್ಷಿತವಾಗಿರುತ್ತದೆ.',
      addRxBtn: 'ಸೂಚಿಸಿದ ಔಷಧ ಸೇರಿಸಿ',
      searchRxPlaceholder: 'ಔಷಧಿ, ವೈದ್ಯರು, ಕ್ಲಿನಿಕ್ ಅಥವಾ ದಿನಾಂಕದಿಂದ ಹುಡುಕಿ...',
      noRxTitle: 'ಇನ್ನೂ ಯಾವುದೇ ಔಷಧ ಚೀಟಿ ಉಳಿಸಿಲ್ಲ',
      noRxBody: 'ಔಷಧಿಗಳ ಹೆಸರು ಮತ್ತು ಪ್ರಮಾಣವನ್ನು ಎಂದಿಗೂ ಕಳೆದುಕೊಳ್ಳದಂತೆ ಇಲ್ಲಿ ದಾಖಲಿಸಿ.',
      rxFormTitle: 'ಚರ್ಮರೋಗ ತಜ್ಞರ ಚೀಟಿ ಉಳಿಸಿ',
      rxDoctorName: 'ವೈದ್ಯರ ಹೆಸರು *',
      rxClinicName: 'ಕ್ಲಿನಿಕ್ / ಆಸ್ಪತ್ರೆ ಹೆಸರು',
      rxVisitDate: 'ಭೇಟಿ ದಿನಾಂಕ *',
      rxCondition: 'ಚಿಕಿತ್ಸೆ ಪಡೆದ ಸ್ಥಿತಿ',
      rxFollowUpDate: 'ಮುಂದಿನ ಭೇಟಿ ದಿನಾಂಕ',
      rxNotes: 'ವೈದ್ಯಕೀಯ ಟಿಪ್ಪಣಿಗಳು ಮತ್ತು ಸಲಹೆ',
      rxMedsHeading: 'ಸೂಚಿಸಿದ ಔಷಧಿಗಳು',
      addMedicationRow: '+ ಇನ್ನೊಂದು ಔಷಧ ಸೇರಿಸಿ',
      medName: 'ಔಷಧದ ಹೆಸರು *',
      medDosage: 'ಪ್ರಮಾಣ / ಶಕ್ತಿ',
      medFrequency: 'ಆವರ್ತನ (ಉದಾ: ದಿನಕ್ಕೆ ಎರಡು ಬಾರಿ)',
      medDuration: 'ಅವಧಿ (ಉದಾ: 14 ದಿನಗಳು)',
      medInstructions: 'ವಿಶೇಷ ಸೂಚನೆಗಳು (ಉದಾ: ಸ್ನಾನದ ನಂತರ ತೆಳುವಾಗಿ ಹಚ್ಚಿ)',
      saveRxBtn: 'ಚೀಟಿ ಉಳಿಸಿ',
      savingRx: 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...',
      cancelBtn: 'ರದ್ದುಮಾಡಿ',
      deleteRxBtn: 'ಅಳಿಸಿ',
      printRxBtn: 'ಮುದ್ರಿಸಿ',
      linkedScanLabel: 'ಸಂಪರ್ಕಿತ ಸ್ಕ್ಯಾನ್',
      followUpLabel: 'ಮುಂದಿನ ಭೇಟಿ',
      rxValidationError: 'ದಯವಿಟ್ಟು ವೈದ್ಯರ ಹೆಸರು, ಭೇಟಿ ದಿನಾಂಕ ಮತ್ತು ಕನಿಷ್ಠ ಒಂದು ಔಷಧದ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.',

      modelTitle: 'AI ಮಾದರಿ ಕಾರ್ಯಕ್ಷಮತೆ ಮತ್ತು ಸುರಕ್ಷತಾ ಮಿತಿಗಳು',
      modelSubtitle: '9-ವರ್ಗಗಳ EfficientNet-B0 ಚರ್ಮ ತಪಾಸಣಾ ಮಾದರಿಯ ಪಾರದರ್ಶಕ ಮೌಲ್ಯಮಾಪನ ಅಂಕಿಅಂಶಗಳು.',
      valAccuracyLabel: 'ಮೌಲ್ಯಮಾಪನ ನಿಖರತೆ',
      macroF1Label: 'ಮ್ಯಾಕ್ರೋ F1 ಅಂಕ',
      classesCountLabel: 'ಬೆಂಬಲಿತ ವರ್ಗಗಳು',
      metricsTableTitle: 'ಪ್ರತಿ ವರ್ಗದ ಮೌಲ್ಯಮಾಪನ ಅಂಕಗಳು',
      colCondition: 'ಸ್ಥಿತಿ',
      colPrecision: 'ನಿಖರತೆ (Precision)',
      colRecall: 'ರಿಕಾಲ್ (Recall)',
      colF1: 'F1 ಅಂಕ',
      colNotes: 'ಸಂಕ್ಷಿಪ್ತ ವಿವರಣೆ',
      matrixTitle: '9×9 ಗೊಂದಲ ಮ್ಯಾಟ್ರಿಕ್ಸ್ (Confusion Matrix)',
      matrixSubtitle: 'ಸಾಲುಗಳು ನೈಜ ವೈದ್ಯಕೀಯ ವರ್ಗಗಳು; ಕಾಲಮ್‌ಗಳು ಮಾದರಿಯ ಊಹೆಗಳನ್ನು ತೋರಿಸುತ್ತವೆ.',
      matrixAxisHint: 'ನೈಜ (ಸಾಲು) vs ಊಹೆ (ಕಾಲಮ್)',
      limitationsTitle: 'ಮುಖ್ಯ ವೈದ್ಯಕೀಯ ಮಿತಿಗಳು',
      limitationsItems: [
        'ಈ ಮಾದರಿಯು 9 ನಿರ್ದಿಷ್ಟ ಚರ್ಮ ವರ್ಗಗಳ ಮೇಲೆ ಮಾತ್ರ ತರಬೇತಿ ಪಡೆದಿದೆ; ಇದರ ಹೊರಗಿನ ಸ್ಥಿತಿಗಳನ್ನು (ಉದಾ: ಬೇಸಲ್ ಸೆಲ್ ಕಾರ್ಸಿನೋಮಾ) ನೇರವಾಗಿ ಗುರುತಿಸಲಾಗುವುದಿಲ್ಲ.',
        'ಚರ್ಮದ ಬಣ್ಣದ ವೈವಿಧ್ಯತೆ, ಕೂದಲು, ನೆರಳು, ಪೆನ್ ಗುರುತುಗಳು ಮತ್ತು ಕ್ಯಾಮೆರಾ ಮಸುಕು ನಿಖರತೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಬಹುದು.',
        'Actinic keratosis ಮತ್ತು Squamous cell carcinoma ಒಂದೇ ರೀತಿ ಕಾಣಿಸಬಹುದು — ಎರಡಕ್ಕೂ ನೇರ ವೈದ್ಯರ ಪರೀಕ್ಷೆ ಅಗತ್ಯ.',
        'ಈ ಸಾಧನವು ಜಾಗೃತಿ ಮತ್ತು ಪ್ರಾಥಮಿಕ ತಪಾಸಣೆಗೆ ಮಾತ್ರ; ಇದು ಡರ್ಮೋಸ್ಕೋಪಿ ಅಥವಾ ಬಯಾಪ್ಸಿಗೆ ಪರ್ಯಾಯವಲ್ಲ.',
      ],
      legacyLinkLabel: 'ಹಳೆಯ ಕ್ಲಾಸಿಕ್ ವೀಕ್ಷಣೆ ತೆರೆಯಿರಿ (/legacy)',
      modelFetchError: 'ಸರ್ವರ್‌ನಿಂದ ಮಾದರಿ ಕಾರ್ಯಕ್ಷಮತೆ ವಿವರಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
      loadingLabel: 'ಮಾದರಿ ದತ್ತಾಂಶ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
      retryBtn: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    },
    diseases: {
      'Actinic keratosis': {
        name: 'ಆಕ್ಟಿನಿಕ್ ಕೆರಾಟೋಸಿಸ್',
        info: 'ದೀರ್ಘಕಾಲದ ಬಿಸಿಲಿಗೆ ಒಡ್ಡಿಕೊಳ್ಳುವುದರಿಂದ ಉಂಟಾಗುವ ಒರಟು, ಪೊರೆಯಂತಿರುವ ಚರ್ಮದ ಕಲೆ. ಚಿಕಿತ್ಸೆ ನೀಡದಿದ್ದರೆ ಸ್ಕ್ವಾಮಸ್ ಸೆಲ್ ಕಾರ್ಸಿನೋಮಾವಾಗಿ ಬದಲಾಗಬಹುದು.',
        precautions: [
          'ಪ್ರತಿದಿನ SPF 30 ಅಥವಾ ಹೆಚ್ಚಿನ ಸನ್‌ಸ್ಕ್ರೀನ್ ಹಚ್ಚಿ ಮತ್ತು ನಿಯಮಿತವಾಗಿ ಮರುಹಚ್ಚಿ.',
          'ಬಟ್ಟೆ ಮತ್ತು ಟೋಪಿಯಿಂದ ಚರ್ಮವನ್ನು ಮುಚ್ಚಿ, ಬೆಳಿಗ್ಗೆ 11 ರಿಂದ ಮಧ್ಯಾಹ್ನ 3 ರವರೆಗೆ ಬಿಸಿಲನ್ನು ಮಿತಿಗೊಳಿಸಿ.',
          'ಸನ್‌ಬೆಡ್‌ಗಳು ಮತ್ತು ಟ್ಯಾನಿಂಗ್ ದೀಪಗಳನ್ನು ತಪ್ಪಿಸಿ.',
          'ಹೊಸ ಒರಟು ಕಲೆಗಳಿಗಾಗಿ ನಿಮ್ಮ ಚರ್ಮವನ್ನು ನಿಯಮಿತವಾಗಿ ಪರಿಶೀಲಿಸಿ.',
          'ತುಟಿಗಳ ಮೇಲಿನ ಕಲೆಗಳು, ಹೊಸ ಬೆಳವಣಿಗೆಗಳು ಅಥವಾ ರಕ್ತಸ್ರಾವ, ಬೆಳವಣಿಗೆ ಅಥವಾ ನೋವು ಕಂಡುಬಂದರೆ ತಕ್ಷಣ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
        ],
      },
      'Atopic Dermatitis': {
        name: 'ಅಟೋಪಿಕ್ ಡರ್ಮಟೈಟಿಸ್ (ಎಕ್ಸಿಮಾ)',
        info: 'ಚರ್ಮ ಒಣಗುವಿಕೆ, ತುರಿಕೆ ಮತ್ತು ಉರಿಯೂತವನ್ನು ಉಂಟುಮಾಡುವ ಸಾಮಾನ್ಯ ಎಕ್ಸಿಮಾ ರೂಪ. ಇದು ಸಾಂಕ್ರಾಮಿಕವಲ್ಲ.',
        precautions: [
          'ದಿನಕ್ಕೆ ಕನಿಷ್ಠ ಎರಡು ಬಾರಿ ಸುಗಂಧ ರಹಿತ ಮಾಯಿಶ್ಚರೈಸರ್ (ಎಮೋಲಿಯೆಂಟ್) ಹಚ್ಚಿ.',
          'ಕೆರೆಯುವುದು, ಕಠಿಣ ಸಾಬೂನುಗಳು ಮತ್ತು ನಿಮಗೆ ಅಲರ್ಜಿ ತರುವ ಅಂಶಗಳನ್ನು ತಪ್ಪಿಸಿ.',
          'ಪ್ಯಾರಾಫಿನ್ ಆಧಾರಿತ ಕ್ರೀಮ್‌ಗಳು ಬಟ್ಟೆಗೆ ಅಂಟಿದರೆ ಬೆಂಕಿ ಹಿಡಿಯುವ ಸಾಧ್ಯತೆ ಇರುತ್ತದೆ, ಆದ್ದರಿಂದ ಬೆಂಕಿಯಿಂದ ದೂರವಿರಿ.',
          'ದದ್ದುಗಳಿಂದ ನೀರು/ಕೀವು ಸೋರಿದರೆ, ಗುಳ್ಳೆಗಳು ಬಂದರೆ, ತೀವ್ರ ನೋವು, ಊತ, ವೇಗವಾಗಿ ಹರಡುವುದು ಅಥವಾ ಜ್ವರ ಇದ್ದರೆ ತಕ್ಷಣ ವೈದ್ಯಕೀಯ ಸಹಾಯ ಪಡೆಯಿರಿ.',
        ],
      },
      'Benign keratosis': {
        name: 'ಬಿನೈನ್ ಕೆರಾಟೋಸಿಸ್ (ಅಪಾಯವಿಲ್ಲದ ಬೆಳವಣಿಗೆ)',
        info: 'ವಯಸ್ಸಾದಂತೆ ಸಾಮಾನ್ಯವಾಗಿ ಕಾಣಿಸಿಕೊಳ್ಳುವ ಸೆಬೋರಿಯಿಕ್ ಕೆರಾಟೋಸಿಸ್‌ನಂತಹ ಕ್ಯಾನ್ಸರ್-ರಹಿತ ಚರ್ಮದ ಬೆಳವಣಿಗೆ.',
        precautions: [
          'ಇದನ್ನು ನೀವೇ ಕತ್ತರಿಸುವುದು, ಸುಡುವುದು, ಹಿಂಡುವುದು ಅಥವಾ ತೆಗೆದುಹಾಕಲು ಪ್ರಯತ್ನಿಸಬೇಡಿ.',
          'ಅದನ್ನು ಕೆರೆಯುವುದು ಅಥವಾ ಬಿಗಿಯಾದ ಬಟ್ಟೆಯಿಂದ ಉಜ್ಜುವುದನ್ನು ತಪ್ಪಿಸಿ.',
          'ಅದು ಬೆಳೆದರೆ, ಬಣ್ಣ ಅಥವಾ ಆಕಾರ ಬದಲಾದರೆ, ರಕ್ತಸ್ರಾವವಾದರೆ, ತುರಿಕೆ ಅಥವಾ ನೋವು ಬಂದರೆ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
        ],
      },
      Dermatofibroma: {
        name: 'ಡರ್ಮಟೋಫೈಬ್ರೋಮಾ',
        info: 'ಸಾಮಾನ್ಯವಾಗಿ ಕಾಲುಗಳ ಮೇಲೆ ಕಾಣಿಸಿಕೊಳ್ಳುವ ಚಿಕ್ಕ, ಗಟ್ಟಿಯಾದ, ಹಾನಿಕಾರಕವಲ್ಲದ ಚರ್ಮದ ಗಂಟು.',
        precautions: [
          'ಇದನ್ನು ನೀವೇ ಕತ್ತರಿಸುವುದು, ಸುಡುವುದು, ಹಿಂಡುವುದು ಅಥವಾ ತೆಗೆದುಹಾಕಲು ಪ್ರಯತ್ನಿಸಬೇಡಿ.',
          'ಅದರ ಸುತ್ತ ಶೇವಿಂಗ್ ಮಾಡುವಾಗ ಗಾಯವಾಗದಂತೆ ಎಚ್ಚರ ವಹಿಸಿ.',
          'ಅದು ಬೆಳೆದರೆ, ಬಣ್ಣ ಅಥವಾ ಆಕಾರ ಬದಲಾದರೆ, ರಕ್ತಸ್ರಾವವಾದರೆ, ತುರಿಕೆ ಅಥವಾ ನೋವು ಬಂದರೆ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
        ],
      },
      'Melanocytic nevus': {
        name: 'ಮೆಲನೋಸೈಟಿಕ್ ನೆವಸ್ (ಸಾಮಾನ್ಯ ಮಚ್ಚೆ)',
        info: 'ವರ್ಣದ್ರವ್ಯ ಕೋಶಗಳಿಂದ ಉಂಟಾಗುವ ಸಾಮಾನ್ಯ ಮಚ್ಚೆ. ಸಾಮಾನ್ಯವಾಗಿ ಹಾನಿಕಾರಕವಲ್ಲ, ಆದರೆ ಬದಲಾವಣೆಗಳಿದ್ದರೆ ಪರೀಕ್ಷಿಸಬೇಕು.',
        precautions: [
          'ಹೊರಗೆ ಹೋಗುವಾಗ SPF 30 ಅಥವಾ ಹೆಚ್ಚಿನ ಸನ್‌ಸ್ಕ್ರೀನ್ ಬಳಸಿ ಮತ್ತು ಮರುಹಚ್ಚಿ.',
          'ಬಟ್ಟೆ ಮತ್ತು ಟೋಪಿಯಿಂದ ರಕ್ಷಣೆ ಪಡೆಯಿರಿ ಹಾಗೂ ಬೆಳಿಗ್ಗೆ 11 ರಿಂದ ಮಧ್ಯಾಹ್ನ 3 ರವರೆಗೆ ಬಿಸಿಲನ್ನು ತಪ್ಪಿಸಿ.',
          'ಸನ್‌ಬೆಡ್‌ಗಳು ಮತ್ತು ಸನ್‌ಲ್ಯಾಂಪ್‌ಗಳನ್ನು ಬಳಸಬೇಡಿ.',
          'ನಿಮ್ಮ ಮಚ್ಚೆಗಳ ಆಕಾರ, ಅಂಚು ಅಥವಾ ಬಣ್ಣದಲ್ಲಿ ಬದಲಾವಣೆಗಳಿಗಾಗಿ ನಿಯಮಿತವಾಗಿ ಗಮನಿಸಿ.',
          'ಮಚ್ಚೆಯನ್ನು ನೀವೇ ಕತ್ತರಿಸಬೇಡಿ ಅಥವಾ ತೆಗೆಯಬೇಡಿ; ಅದು ಬೆಳೆದರೆ, ಬಣ್ಣ ಬದಲಾದರೆ, ರಕ್ತಸ್ರಾವವಾದರೆ, ತುರಿಕೆ ಅಥವಾ ನೋವಿದ್ದರೆ ವೈದ್ಯರನ್ನು ನೋಡಿ.',
        ],
      },
      Melanoma: {
        name: 'ಮೆಲನೋಮಾ',
        info: 'ದೇಹದ ಇತರ ಭಾಗಗಳಿಗೆ ಹರಡಬಹುದಾದ ಗಂಭೀರ ಚರ್ಮದ ಕ್ಯಾನ್ಸರ್. ಶೀಘ್ರ ತಜ್ಞ ವೈದ್ಯಕೀಯ ತಪಾಸಣೆ ಮತ್ತು ಚಿಕಿತ್ಸೆ ಬಹಳ ಮುಖ್ಯ.',
        precautions: [
          'ಸಾಧ್ಯವಾದಷ್ಟು ಬೇಗ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ ಮತ್ತು ಅವರ ಚಿಕಿತ್ಸಾ ಯೋಜನೆಯನ್ನು ಅನುಸರಿಸಿ.',
          'ಇದನ್ನು ನೀವೇ ಕತ್ತರಿಸುವುದು, ಸುಡುವುದು, ಹಿಂಡುವುದು ಅಥವಾ ತೆಗೆದುಹಾಕಲು ಪ್ರಯತ್ನಿಸಬೇಡಿ.',
          'ಮನೆಮದ್ದುಗಳ ಮೇಲೆ ಅವಲಂಬಿತರಾಗಬೇಡಿ.',
          'SPF 30+ ಸನ್‌ಸ್ಕ್ರೀನ್, ಟೋಪಿ ಮತ್ತು ಬಟ್ಟೆಗಳಿಂದ ಬಿಸಿಲಿನಿಂದ ರಕ್ಷಿಸಿಕೊಳ್ಳಿ ಮತ್ತು ಸನ್‌ಬೆಡ್‌ಗಳನ್ನು ಸಂಪೂರ್ಣವಾಗಿ ತಪ್ಪಿಸಿ.',
        ],
      },
      'Squamous cell carcinoma': {
        name: 'ಸ್ಕ್ವಾಮಸ್ ಸೆಲ್ ಕಾರ್ಸಿನೋಮಾ',
        info: 'ಚರ್ಮರೋಗ ತಜ್ಞರಿಂದ ಸಮಯೋಚಿತ ವೈದ್ಯಕೀಯ ಚಿಕಿತ್ಸೆ ಅಗತ್ಯವಿರುವ ಸಾಮಾನ್ಯ ಚರ್ಮದ ಕ್ಯಾನ್ಸರ್.',
        precautions: [
          'ಶೀಘ್ರವೇ ಚರ್ಮರೋಗ ತಜ್ಞರನ್ನು ಭೇಟಿ ಮಾಡಿ ಮತ್ತು ಚಿಕಿತ್ಸಾ ಯೋಜನೆಯನ್ನು ಅನುಸರಿಸಿ.',
          'ಇದನ್ನು ನೀವೇ ಕತ್ತರಿಸುವುದು, ಸುಡುವುದು, ಹಿಂಡುವುದು ಅಥವಾ ತೆಗೆದುಹಾಕಲು ಪ್ರಯತ್ನಿಸಬೇಡಿ.',
          'ಮನೆಮದ್ದುಗಳನ್ನು ನಂಬಬೇಡಿ.',
          'SPF 30+ ಸನ್‌ಸ್ಕ್ರೀನ್, ರಕ್ಷಣಾತ್ಮಕ ಬಟ್ಟೆ ಬಳಸಿ ಮತ್ತು ಬೆಳಿಗ್ಗೆ 11–ಮಧ್ಯಾಹ್ನ 3 ರ ಬಿಸಿಲು ಹಾಗೂ ಸನ್‌ಬೆಡ್‌ಗಳಿಂದ ದೂರವಿರಿ.',
        ],
      },
      'Tinea Ringworm Candidiasis': {
        name: 'ಟೀನಿಯಾ / ಹುಳುಕಡ್ಡಿ / ಕ್ಯಾಂಡಿಡಾ ಸೋಂಕು',
        info: 'ಚರ್ಮದ ಮೇಲ್ಮೈಯ ಶಿಲೀಂಧ್ರ (ಫಂಗಸ್) ಅಥವಾ ಯೀಸ್ಟ್ ಸೋಂಕು. ರಿಂಗ್‌ವರ್ಮ್ ಹುಳುವಿನಿಂದಲ್ಲ, ಶಿಲೀಂಧ್ರದಿಂದ ಉಂಟಾಗುತ್ತದೆ.',
        precautions: [
          'ಆಂಟಿ-ಫಂಗಲ್ ಚಿಕಿತ್ಸೆಯ ಬಗ್ಗೆ ವೈದ್ಯರು ಅಥವಾ ಔಷಧಿಕಾರರನ್ನು ಕೇಳಿ ಮತ್ತು ಬೇಗನೆ ಪ್ರಾರಂಭಿಸಿ.',
          'ಟವೆಲ್, ಬಾಚಣಿಗೆ ಅಥವಾ ಬೆಡ್‌ಶೀಟ್‌ಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಬೇಡಿ ಮತ್ತು ಅವುಗಳನ್ನು ನಿಯಮಿತವಾಗಿ ಬಿಸಿ ನೀರಿನಲ್ಲಿ ತೊಳೆಯಿರಿ.',
          'ಸೋಂಕು ಹರಡದಂತೆ ದದ್ದುಗಳನ್ನು ಕೆರೆಯಬೇಡಿ.',
          'ತಲೆಯ ಚರ್ಮದಲ್ಲಿ ಇದ್ದರೆ, ಸುಧಾರಿಸದಿದ್ದರೆ, ಅಥವಾ ನಿಮಗೆ ಮಧುಮೇಹ ಅಥವಾ ಕಡಿಮೆ ರೋಗನಿರೋಧಕ ಶಕ್ತಿ ಇದ್ದರೆ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
        ],
      },
      'Vascular lesion': {
        name: 'ನಾಳೀಯ ಗಾಯ (Vascular Lesion)',
        info: 'ಚೆರಿ ಆಂಜಿಯೋಮಾದಂತಹ ರಕ್ತನಾಳಗಳಿಂದ ರೂಪುಗೊಂಡ ಗುರುತು. ಇವುಗಳಲ್ಲಿ ಅನೇಕವು ಹಾನಿಕಾರಕವಲ್ಲ.',
        precautions: [
          'ಇದನ್ನು ನೀವೇ ಕತ್ತರಿಸುವುದು, ಸುಡುವುದು, ಹಿಂಡುವುದು ಅಥವಾ ತೆಗೆದುಹಾಕಲು ಪ್ರಯತ್ನಿಸಬೇಡಿ.',
          'ಪೆಟ್ಟು ಮತ್ತು ಗೀರುಗಳಿಂದ ರಕ್ಷಿಸಿ; ರಕ್ತ ಬಂದರೆ ಸ್ವಚ್ಛವಾದ ಬಟ್ಟೆಯಿಂದ ಒತ್ತಿ ಹಿಡಿಯಿರಿ.',
          'ಪದೇ ಪದೇ ರಕ್ತಸ್ರಾವವಾದರೆ, ವೇಗವಾಗಿ ಬೆಳೆದರೆ ಅಥವಾ ರೂಪ ಬದಲಾದರೆ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
        ],
      },
    },
  },
}

export function getDiseaseTranslation(lang: LangCode, className: string): DiseaseTranslation {
  const bundle = TRANSLATIONS[lang] ?? TRANSLATIONS.en
  if (className in bundle.diseases) {
    return bundle.diseases[className as DiseaseClassName]
  }
  const fallback = TRANSLATIONS.en.diseases[className as DiseaseClassName]
  if (fallback) return fallback
  return {
    name: className,
    info: '',
    precautions: [],
  }
}
