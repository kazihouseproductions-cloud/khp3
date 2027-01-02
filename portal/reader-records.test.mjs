import assert from "node:assert/strict";
import test from "node:test";
import {readerChange,readerRecords} from "./connected/reader-data.mjs";

test("Reader management keeps leading zeros and converts inclusive Dhaka dates exactly once",()=>{
  const reader={id:"east",version:"9"};
  const first={id:"v1",reader_id:reader.id,pin:"001",person_id:null,start:"2028-02-28",stop:"2028-03-01"};
  const {assignments:[prior],history} = readerRecords({assignments:[first],history:[first]},[]);
  assert.equal(prior.end,"2028-02-29");
  assert.equal(history[0].after.hold,true);
  const fields={start:prior.start,end:prior.end,reason:"Returning member"};
  assert.deepEqual(readerChange({reader,fields,prior,user:"person"}),{kind:"mapping",reader_id:"east",
    base_version:"9",assignment_id:"v1",pin:"001",person_id:"person",reason:fields.reason,start:first.start,end:first.stop});
  const hold=readerChange({reader,fields:{...fields,pin:"001",end:""},user:"hold"});
  assert.equal(hold.end,"9999-12-31");
  assert.equal(hold.person_id,null);
});
test("Punch review sends the evidence revision and prior decision independently of the reader version",()=>{
  const reader={id:"west",version:"7"};
  const record={id:"e",pin:"001",decision_id:"d",version:"2",instant:"2027-01-02T03:00:00Z",
    decision:"exclude",reasons:[]};
  const {evidence:[row]}=readerRecords({assignments:[],history:[]},[{reader:reader.id,record}]);
  assert.equal(row.resolved,true);
  assert.deepEqual(readerChange({reader,fields:{reason:"Correction"},row,dir:"reverse"}),
    {kind:"punch",reader_id:"west",event_id:"e",base_version:"2",previous:"d",action:"reverse",reason:"Correction"});
});
