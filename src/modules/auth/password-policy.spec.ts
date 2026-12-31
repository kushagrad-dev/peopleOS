import { checkPassword, needsEnrollment } from './password-policy';
describe('account security policies',()=>{
  it('checks new passwords without changing login compatibility',()=>{
    for(const value of ['short','Password123456','qwerty123456','abcabcabcabc','🙂'.repeat(19)]) expect(()=>checkPassword(value)).toThrow();
    expect(()=>checkPassword('sample-only meadow walk 83')).not.toThrow();
  });
  it('limits mandatory enrollment to configured privileged roles',()=>{
    const tenant={privilegedMfa:true};
    expect(needsEnrollment({role:'HR_MANAGER',tenant})).toBe(true);
    expect(needsEnrollment({role:'EMPLOYEE',tenant})).toBe(false);
    expect(needsEnrollment({role:'OWNER',tenant,otpEnabled:true})).toBe(false);
  });
});
