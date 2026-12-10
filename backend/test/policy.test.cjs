const {test}=require('node:test');const assert=require('node:assert/strict');const {canSection,canDirect,canConversation,safeFile}=require('../src/policy');
const student={_id:'u1',role:'student',section:'a'},faculty={_id:'u2',role:'faculty',sections:['b']},admin={_id:'u3',role:'admin'};
test('student sees only assigned section',()=>{assert.equal(canSection(student,'a'),true);assert.equal(canSection(student,'b'),false)});
test('faculty sees only assigned sections',()=>{assert.equal(canSection(faculty,'a'),false);assert.equal(canSection(faculty,'b'),true)});
test('admin can manage sections',()=>assert.equal(canSection(admin,'a'),true));
test('groups require the right role and assigned section',()=>{
  const official={kind:'group',section:'a'};
  const unofficial={...official,groupType:'unofficial'};
  const teacher={...faculty,sections:['a']};
  assert.equal(canConversation(student,official),true);
  assert.equal(canConversation(student,unofficial),true);
  assert.equal(canConversation(faculty,official),false);
  assert.equal(canConversation(teacher,official),true);
  assert.equal(canConversation(teacher,unofficial),false);
  assert.equal(canConversation(admin,official),false);
});
test('direct messages require same-role membership and student classmates',()=>{
  const peer={...student,_id:'u4'};
  assert.equal(canDirect(student,peer),true);
  assert.equal(canDirect(student,{...peer,section:'b'}),false);
  assert.equal(canDirect(faculty,{...faculty,_id:'u5',sections:[]}),true);
  assert.equal(canConversation(student,{kind:'direct',members:[student,peer]}),true);
  for(const other of [faculty,admin]){
    const room={kind:'direct',members:[student,other]};
    assert.equal(canConversation(student,room),false);
    assert.equal(canConversation(other,room),false);
  }
});
test('valid PDF signature accepted',()=>assert.equal(safeFile('notes.pdf',Buffer.from('%PDF-1.7')),'application/pdf'));
test('disguised executable rejected',()=>assert.equal(safeFile('notes.pdf',Buffer.from('MZ executable')),null));
test('HTML and executable extensions rejected',()=>{assert.equal(safeFile('x.html',Buffer.from('<html>')),null);assert.equal(safeFile('x.exe',Buffer.from('MZ')),null)});
