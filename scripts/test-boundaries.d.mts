export declare const boundaryConfigs: Readonly<Record<string, string>>;

export declare function boundaryOf(root: string, file: string): string;

export declare function testFiles(root: string): string[];

export declare function filesForBoundary(root: string, boundary: string): string[];

export declare function boundaryReport(root: string): Record<string, string[]>;

export declare function configOfBoundary(config: string): string | undefined;
