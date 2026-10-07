/**
 * Bank list for the Bank screen's picker. The tester only ever sees the
 * name; the code is stored with the saved account behind the form.
 *
 * NGN only. Codes are NIBSS institution codes (e.g. OPay = 100004) written
 * from memory — VERIFY every code against your payout provider's own bank
 * list before any real payout is switched on.
 */
export interface NgBank {
  name: string;
  code: string;
}

export const NG_BANKS: NgBank[] = [
  { name: "Access Bank", code: "000014" },
  { name: "Citibank", code: "000009" },
  { name: "Ecobank", code: "000010" },
  { name: "Fidelity Bank", code: "000007" },
  { name: "First Bank of Nigeria", code: "000016" },
  { name: "First City Monument Bank (FCMB)", code: "000003" },
  { name: "Guaranty Trust Bank (GTBank)", code: "000013" },
  { name: "Heritage Bank", code: "000020" },
  { name: "Jaiz Bank", code: "000006" },
  { name: "Keystone Bank", code: "000002" },
  { name: "Kuda Bank", code: "090267" },
  { name: "Moniepoint MFB", code: "090405" },
  { name: "OPay", code: "100004" },
  { name: "PalmPay", code: "100033" },
  { name: "Polaris Bank", code: "000008" },
  { name: "Providus Bank", code: "000023" },
  { name: "Stanbic IBTC Bank", code: "000012" },
  { name: "Standard Chartered Bank", code: "000021" },
  { name: "Sterling Bank", code: "000001" },
  { name: "Union Bank", code: "000018" },
  { name: "United Bank for Africa (UBA)", code: "000004" },
  { name: "Unity Bank", code: "000011" },
  { name: "Wema Bank", code: "000017" },
  { name: "Zenith Bank", code: "000015" },
];
