export interface PasswordEvaluation {
  score: number // 0..4
  level: 'empty' | 'weak' | 'fair' | 'good' | 'strong'
  label: string
  hasMin8: boolean
  hasAlphaMixed: boolean
  hasNumber: boolean
  hasSpecial: boolean
  isRecommended: boolean
}

export function evaluatePasswordStrength(password: string): PasswordEvaluation {
  const hasMin8 = password.length >= 8
  const hasAlphaMixed = /[a-z]/.test(password) && /[A-Z]/.test(password)
  const hasAnyAlpha = /[A-Za-z]/.test(password)
  const hasNumber = /\d/.test(password)
  const hasSpecial = /[^A-Za-z0-9]/.test(password)

  if (!password) {
    return {
      score: 0,
      level: 'empty',
      label: 'Enter a password (min. 8 characters recommended)',
      hasMin8: false,
      hasAlphaMixed: false,
      hasNumber: false,
      hasSpecial: false,
      isRecommended: false,
    }
  }

  let score = 0
  if (hasMin8) score += 1
  if (hasAlphaMixed) score += 1
  else if (hasAnyAlpha && password.length >= 6) score += 0.5
  if (hasNumber) score += 1
  if (hasSpecial) score += 1

  const isRecommended = hasMin8 && hasAlphaMixed && hasNumber && hasSpecial

  if (score >= 4) {
    return {
      score: 4,
      level: 'strong',
      label: 'Strong password',
      hasMin8,
      hasAlphaMixed,
      hasNumber,
      hasSpecial,
      isRecommended,
    }
  }
  if (score >= 3 && hasMin8) {
    return {
      score: 3,
      level: 'good',
      label: 'Good — add missing rule for Strong',
      hasMin8,
      hasAlphaMixed,
      hasNumber,
      hasSpecial,
      isRecommended,
    }
  }
  if (score >= 2) {
    return {
      score: 2,
      level: 'fair',
      label: hasMin8 ? 'Fair — add numbers or symbols' : 'Fair — use 8+ characters',
      hasMin8,
      hasAlphaMixed,
      hasNumber,
      hasSpecial,
      isRecommended,
    }
  }
  return {
    score: 1,
    level: 'weak',
    label: 'Weak — needs 8+ chars, letters, number & symbol',
    hasMin8,
    hasAlphaMixed,
    hasNumber,
    hasSpecial,
    isRecommended,
  }
}
