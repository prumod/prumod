declare function Exception(tag: string): new () => { readonly _tag: string };

export class InvalidAmountError extends Exception("InvalidAmount") {}
