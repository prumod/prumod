// The signed-in user as better-auth's session returns it. The request context reads it.
export type SignedInPerson = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
};
