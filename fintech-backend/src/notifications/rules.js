function safeTest(pattern, value) {
  try {
    return new RegExp(pattern, "i").test(value);
  } catch {
    return false;
  }
}

function capture(pattern, text) {
  if (!pattern) return undefined;
  try {
    return new RegExp(pattern, "i").exec(text)?.[1]?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function applyRules(rules, rawText, fallbackTime) {
  const text = rawText.slice(0, 20000);
  const amountRaw = capture(rules.amountPattern, text)?.replace(/[,\s]/g, "");
  const amount =
    amountRaw && /^\d+(\.\d{1,2})?$/.test(amountRaw) && Number(amountRaw) > 0
      ? amountRaw
      : undefined;
  const when = capture(rules.dateTimePattern, text);
  const parsedWhen = when ? new Date(when) : undefined;
  return {
    isCredit: safeTest(rules.creditPattern, text),
    isFailure: rules.failurePattern
      ? safeTest(rules.failurePattern, text)
      : false,
    amount,
    upiRef: capture(rules.upiRefPattern, text),
    payerVpa: capture(rules.payerVpaPattern, text),
    payerName: capture(rules.payerNamePattern, text),
    receivingVpa: capture(rules.receivingVpaPattern, text),
    receivingAccountLast4: capture(rules.receivingAccountLast4Pattern, text),
    txnTimestamp:
      parsedWhen && !Number.isNaN(parsedWhen.getTime())
        ? parsedWhen
        : fallbackTime,
    orderId: capture(rules.orderIdPattern, text),
  };
}

module.exports = { safeTest, applyRules };
