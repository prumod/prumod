export declare const boundaryConfigs: Readonly<Record<string, string>>;

export declare const propertyTests: string;
export declare const dbPropertyTests: string;

export declare const include: string[];

export declare function boundaryOf(root: string, file: string): string;

export declare function testFiles(root: string): string[];

export declare function filesForBoundary(root: string, boundary: string): string[];

export declare function boundaryReport(root: string): Record<string, string[]>;
