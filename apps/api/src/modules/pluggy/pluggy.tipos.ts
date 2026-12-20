import { z } from "zod";

export const pluggyItemSchema = z.object({
  id: z.string(),
  status: z.string(),
  consentExpiresAt: z.string().nullish(),
  connector: z.object({ id: z.number().int(), name: z.string() }).nullish(),
});

export const pluggyContaSchema = z.object({
  id: z.string(),
  name: z.string(),
  marketingName: z.string().nullish(),
  number: z.string().nullish(),
  type: z.string(),
  subtype: z.string().nullish(),
  balance: z.number().nullish(),
  updatedAt: z.string().nullish(),
  currencyCode: z.string().nullish(),
  creditData: z.object({
    creditLimit: z.number().nullish(),
    isLimitFlexible: z.boolean().nullish(),
    balanceDueDate: z.string().nullish(),
  }).nullish(),
});

const contraparteSchema = z.object({
  documentNumber: z.union([z.string(), z.object({ value: z.string().nullish() })]).nullish(),
});

export const pluggyTransacaoSchema = z.object({
  id: z.string(),
  date: z.string(),
  description: z.string().nullish(),
  amount: z.number(),
  amountInAccountCurrency: z.number().nullish(),
  currencyCode: z.string().nullish(),
  // Strings abertas: um valor novo do banco não pode derrubar a leitura da conta; o importador só usa "POSTED".
  status: z.string(),
  type: z.string(),
  category: z.string().nullish(),
  operationType: z.string().nullish(),
  paymentData: z.object({
    payer: contraparteSchema.nullish(),
    receiver: contraparteSchema.nullish(),
    referenceNumber: z.string().nullish(),
  }).nullish(),
  creditCardMetadata: z
    .object({
      installmentNumber: z.number().nullish(),
      totalInstallments: z.number().nullish(),
      billId: z.string().nullish(),
      purchaseDate: z.string().nullish(),
    })
    .nullish(),
});

export const pluggyAuthSchema = z.object({ apiKey: z.string() });
export const listaSchema = <T extends z.ZodType>(item: T) => z.object({ results: z.array(item) });
export const paginaTransacoesSchema = z.object({
  results: z.array(pluggyTransacaoSchema),
  // Query string pronta da próxima página (v2, cursor); a rota só a anexa.
  next: z.string().startsWith("?").nullable(),
});

export type PluggyItem = z.infer<typeof pluggyItemSchema>;
export type PluggyConta = z.infer<typeof pluggyContaSchema>;
export type PluggyTransacao = z.infer<typeof pluggyTransacaoSchema>;

export const pluggyFaturaSchema = z.object({
  id: z.string().nullish(),
  totalAmount: z.number().nullish(),
  totalAmountCurrencyCode: z.string().nullish(),
  dueDate: z.string().nullish(),
  billClosingDate: z.string().nullish(),
  payments: z.array(z.object({
    id: z.string().nullish(),
    amount: z.number().nullish(),
    valueType: z.string().nullish(),
    currencyCode: z.string().nullish(),
    paymentDate: z.string().nullish(),
  })).nullish(),
});

export const pluggyContratoSchema = z.object({
  id: z.string().min(1),
  productName: z.string().trim().min(1),
  kind: z.string(),
  currencyCode: z.string(),
  contractAmount: z.number().nullish(),
  nextInstallmentAmount: z.number().nullish(),
  contractDate: z.string().nullish(),
  dueDate: z.string().nullish(),
  settlementDate: z.string().nullish(),
  payments: z.object({ contractOutstandingBalance: z.number().nullish() }).nullish(),
});

export type PluggyFatura = z.infer<typeof pluggyFaturaSchema>;
export type PluggyContrato = z.infer<typeof pluggyContratoSchema>;
